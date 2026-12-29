// La credencial, armada: el pase con su persona, su evento, su número, su estado y lo que le toca.
// El estado sale del espejo de la base y, cuando la base dice que algo todavía no pasó, se confirma
// con status() en la cadena (con un tope de tiempo: si la red no contesta, vale el espejo). La credencial abierta
// se pone al día sola cada minuto con { chain: false }: esa consulta repetida lee solo la base, nunca la red.
import type { PassPathData } from "../../components/world/path/stops.ts";
import type { DatosCredencial } from "../../lib/credencial-local.ts";
import type { CredentialKind } from "../../lib/credential-kinds.ts";
import type { PlaceId } from "../../world/types.ts";
import { buildLiveGrant, buildPrintedPayload, type LiveGrant } from "../qr.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { getEventQrKeys } from "../qr-keys.ts";
import { countedVisit, liveGate, type CountedVisit } from "../presencia/puerta.ts";
import { getRepo, type BenefitKind, type CheckIn, type EventRecord, type Pass, type PassBenefit, type Person, type TicketType } from "../repo.ts";
import { rumboPass, type PassStatusOnChain } from "../stellar.ts";
import { getRouteGoal } from "../stands.ts";
import { verifyAccessKey } from "./acceso.ts";
import { benefitPlace } from "./camino.ts";
import { readContractCapacity, smallestCapacity, type ContractCapacity } from "./cupo.ts";
import { arrivalOf, withReadings, type Arrival } from "./llegada.ts";

/** Cómo se muestra cada beneficio en la credencial. */
export type BenefitState = "pendiente" | "canjeado" | "pagada" | "paraRetirar" | "sorteo" | "ganado" | "entregado";

export interface CredentialBenefit {
  id: string;
  name: string;
  kind: BenefitKind;
  station: string | null;
  state: BenefitState;
  redeemed: boolean;
  /** Dónde se ve el canje en el registro público. Falta hasta que la red lo confirma. */
  txUrl?: string;
  /** Está en el catálogo del evento pero no en este pase: un premio que todavía se sortea. */
  inDraw: boolean;
  /** En qué lugar de la isla se busca, o null si no es de ninguno. Falta en las copias que un celular guardó antes. */
  place?: PlaceId | null;
}

import { passCharacter } from "../personaje.ts";

export interface CredentialView {
  character?: string | null;
  pass: Pass;
  person: Person;
  event: EventRecord;
  ticketType: TicketType;
  /** Quién es en el evento: asistente, oradora u orador, mentoría, jurado, voluntariado, organización, auspiciante. */
  kind: CredentialKind;
  /** El equipo, si el evento se inscribe por equipos. */
  team: string | null;
  /**
   * "Credencial 3 de 200": el número que dio el contrato al emitir la credencial (el que se puede comprobar en la
   * cadena, y no cambia nunca) y el cupo. Null mientras el contrato no lo confirmó: la credencial dice "Credencial", sin número.
   */
  number: number | null;
  total: number;
  paid: boolean;
  checkedIn: boolean;
  /** "Ya hay 8" y, cuando la puerta la lee, "Con vos somos 9". Falta en las copias que un celular guardó antes. */
  arrival?: Arrival & { txUrl?: string };
  benefits: CredentialBenefit[];
  /** Lo que va dentro del QR de la credencial impresa: "<pase>.<firma>", fijo. */
  qrPayload: string;
  /** Lo que recibe el celular de la persona para armar el QR que rota cada 20 segundos, sin red. Es secreto de este pase. */
  live: LiveGrant;
  /** Solo si el evento tiene un auspicio que paga por persona y esta ya contó. */
  visit?: CountedVisit;
  /** Para el camino que va debajo del QR. Lo suma la página: la consulta de cada minuto no lo necesita. */
  path?: PassPathData;
  /** Si la cadena contestó. Si no, lo que se ve es solo el espejo. */
  chainChecked: boolean;
}

/** Lo que viaja a la pantalla, y a la copia que guarda el celular: una lista explícita, sin el correo de nadie ni el QR impreso. */
export function shownPass({ pass, character, person, ticketType, kind, number, total, paid, checkedIn, arrival, benefits, visit, path }: CredentialView): DatosCredencial {
  return { pass: { id: pass.id }, person: { name: person.name, ...(character ? { character } : {}) }, ticketType: { name: ticketType.name }, kind, number, total, paid, checkedIn, arrival, benefits, visit, path };
}

// Una lectura puede tener hash antes de confirmarse, o ser un intento repetido.
function confirmed(reading: CheckIn) {
  return reading.synced && !reading.duplicate && !!reading.txHash;
}

const CHAIN_TIMEOUT_MS = 4000;

async function readChainStatus(contractId: string | null, account: string | null): Promise<PassStatusOnChain | null> {
  if (!contractId || !account) return null;
  try {
    return await Promise.race([
      rumboPass.status(contractId, account),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), CHAIN_TIMEOUT_MS)),
    ]);
  } catch {
    return null;
  }
}

export function benefitState(benefit: Pick<PassBenefit, "kind" | "source">, redeemed: boolean, paid: boolean): BenefitState {
  if (benefit.source === "raffle" || benefit.kind === "prize") return redeemed ? "entregado" : "ganado";
  if (redeemed) return "canjeado";
  if (benefit.kind === "merch") return paid ? "pagada" : "paraRetirar";
  return "pendiente";
}

/**
 * El número de la credencial y el cupo. El número es el que dio el contrato al emitirla (chainNumber: el que se
 * puede comprobar en la cadena, y no cambia nunca); hasta que el contrato lo confirme, null. Antes se calculaba
 * como el lugar entre las credenciales activas por orden de activación, y cambiaba delante de la persona. El cupo
 * es el de la base, o el del contrato de la entrada si es menor (se recuerda un minuto); sin cupo fijado, las
 * credenciales emitidas (o el número, si es mayor).
 */
function passNumber(all: readonly Pass[], pass: Pass, event: EventRecord, cupo: ContractCapacity | null): { number: number | null; total: number } {
  const issued = all.filter((p) => p.status !== "pending").length;
  const number = pass.chainNumber !== null && pass.chainNumber > 0 ? pass.chainNumber : null;
  return { number, total: smallestCapacity(event.capacity, cupo) ?? Math.max(issued, number ?? 0, 1) };
}

export interface LoadCredentialOptions {
  /**
   * Si se confirma con la cadena lo que la base todavía no tiene (status() y el cupo del contrato). Por omisión sí;
   * false para la consulta que la credencial abierta repite cada minuto: solo la base.
   */
  chain?: boolean;
}

type CredentialResult = CredentialView | { revoked: true; slug: string } | null;

/** La credencial, si la clave de acceso es la del pase. Si no, null: no se dice si el pase existe. */
export async function loadCredential(passId: string, key: unknown, options: LoadCredentialOptions = {}): Promise<CredentialResult> {
  if (!(await verifyAccessKey(passId, key))) return null;
  return loadCredentialUnchecked(passId, options);
}

/** La credencial sin comprobar la clave: para el servidor, después de inscribir. */
export async function loadCredentialUnchecked(passId: string, { chain: askChain = true }: LoadCredentialOptions = {}): Promise<CredentialResult> {
  const repo = getRepo();
  const view = await repo.getPassView(passId);
  if (!view || view.pass.status === "pending") return null;
  if (view.pass.revokedAt) return { revoked: true, slug: view.event.slug };

  const [checkIns, redemptions, catalog, passes, cupo, team, gate, character] = await Promise.all([
    repo.listCheckInsForPass(passId),
    repo.listRedemptionsForPass(passId),
    repo.listBenefits(view.event.id),
    repo.listPasses(view.event.id),
    readContractCapacity(askChain ? view.contractId : null),
    repo.getPassTeam(passId),
    liveGate(view),
    passCharacter(passId),
  ]);

  const visit = gate && gate.station !== null ? await countedVisit(view) : null;
  const qrKeys = await getEventQrKeys(view.event.id);
  const paid = view.ticketType.priceUsdc > 0;
  // Un canje registrado cuenta aunque el contrato lo haya marcado doble: doble quiere decir que ya estaba hecho.
  const redeemedIds = new Set(redemptions.map((r) => r.benefitId));
  let checkedIn = view.pass.status === "checked_in" || checkIns.length > 0;

  const unresolved = view.benefits.filter((b) => b.chainIndex !== null && !redeemedIds.has(b.id));
  let chain: PassStatusOnChain | null = null;
  if (askChain && (!checkedIn || unresolved.length > 0)) chain = await readChainStatus(view.contractId, view.pass.account);
  if (chain) {
    checkedIn = checkedIn || chain.checked_in;
    for (const benefit of unresolved) {
      if (benefit.chainIndex !== null && chain.redeemed.includes(benefit.chainIndex)) redeemedIds.add(benefit.id);
    }
  }

  const isUnconfirmed = view.pass.status !== "checked_in" && checkIns.length > 0;
  const entries = isUnconfirmed ? withReadings(passes, await repo.listCheckIns(view.event.id)) : passes;

  const network = reportNetwork();
  const entryHash = checkIns.find(confirmed)?.txHash;
  const arrival: CredentialView["arrival"] = arrivalOf(entries, passId);
  if (entryHash) arrival.txUrl = explorerUrl(network, "tx", entryHash);
  const redemptionUrls = new Map<string, string>();
  for (const r of redemptions) {
    if (confirmed(r) && r.txHash) redemptionUrls.set(r.benefitId, explorerUrl(network, "tx", r.txHash));
  }

  const routePrize = (await getRouteGoal(view.event.id))?.prizeBenefitId ?? null;
  const benefits: CredentialBenefit[] = view.benefits.map((b) => {
    const redeemed = redeemedIds.has(b.id);
    const place = benefitPlace(b, team !== null, routePrize);
    return { id: b.id, name: b.name, kind: b.kind, station: b.station, state: benefitState(b, redeemed, paid), redeemed, inDraw: false, place, txUrl: redemptionUrls.get(b.id) };
  });
  // Los premios del catálogo que este pase no tiene todavía: están en el sorteo. El de la ruta de stands no:
  // ese se gana visitando stands y la credencial lo cuenta aparte, en su ruta.
  const granted = new Set(view.benefits.map((b) => b.id));
  for (const b of catalog) {
    // Solo el premio que vino con la plantilla (el del sorteo): un premio sumado para los equipos aparece cuando se gana.
    if (b.kind === "prize" && b.templateKey !== null && b.id !== routePrize && !granted.has(b.id)) benefits.push({ id: b.id, name: b.name, kind: b.kind, station: b.station, state: "sorteo", redeemed: false, inDraw: true, place: "raffle" });
  }

  return {
    pass: view.pass,
    person: view.person,
    character,
    event: view.event,
    ticketType: view.ticketType,
    kind: view.ticketType.credentialKind,
    team: team?.name ?? null,
    ...passNumber(passes, view.pass, view.event, cupo),
    paid,
    checkedIn,
    arrival,
    benefits,
    qrPayload: buildPrintedPayload(passId, qrKeys),
    live: { ...buildLiveGrant(passId, qrKeys), ...(gate ? { gate } : {}) },
    ...(visit ? { visit } : {}),
    chainChecked: chain !== null,
  };
}
