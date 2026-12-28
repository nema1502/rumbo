// In English: the sponsor's side of an event. Creating its gate when it is published, opening its pool from the panel with a
// test account that this server keeps, and the numbers that the panel and the report show.
//
// Lo de quien auspicia en un evento: crear la puerta al publicar, abrir el pozo desde el panel y lo que muestran el panel
// y el informe. La cuenta de quien auspicia es de prueba y la guarda este servidor. Abrir el pozo son cuatro pasos en la
// red (la cuenta con su plata, su puesto, el depósito y su número) y cada uno queda anotado: si se corta, tocar otra vez
// sigue desde ahí, y el depósito no se manda de nuevo sin preguntarle antes a la red qué pasó con el anterior.
import { Keypair } from "@stellar/stellar-sdk";
import { deviceLetters } from "../../lib/presencia-lectura.ts";
import { BUSY, tryExclusive } from "../compartido.ts";
import { describeForLog } from "../log.ts";
import { readPool, type PoolView } from "../pozo.ts";
import { getEventPublicKey } from "../qr-keys.ts";
import type { EventRecord } from "../repo.ts";
import { ContractError, TX_TIMEOUT_SECONDS, UsdcUnavailable, fromStroops, keypairSigner, readDeployInfo, toStroops, walletChain } from "../stellar.ts";
import { invitePath, invitedTo, phoneTablesReady } from "./celular/tablas.ts";
import { ensurePoolContract, gateClosesAt, presenceChain, type PoolTerms } from "./contrato.ts";
import {
  changePoolTerms,
  getEventGate,
  getEventPool,
  isOpen,
  listReadyPresences,
  listScannerKeys,
  markEventPool,
  presenceCounts,
  saveEventPool,
  setGateContract,
  sponsorSecret,
  type EventPool,
  type ScannerKey,
} from "./tablas.ts";

/** Quien cobra el pozo es quien cobra las entradas: esa cuenta ya acepta USDC. */
export const organizerOf = (event: EventRecord): string | null => event.organizerAccount ?? readDeployInfo()?.accounts.organizer ?? null;

// ---------- La puerta, al publicar ----------

/** El evento ya pasó, o falta más de un año: su puerta no se puede crear. */
export class GateDateInvalid extends Error {
  constructor() {
    super("La fecha del evento no sirve para un auspicio por persona");
    this.name = "GateDateInvalid";
  }
}

/** La puerta del evento, creada si se eligió y todavía no estaba. Null si entra como siempre. Se llama con el turno de publicar. */
export async function ensureEventGate(event: EventRecord): Promise<string | null> {
  const gate = await getEventGate(event.id);
  if (!gate || gate.contractId) return gate?.contractId ?? null;
  const closesAt = gateClosesAt(event);
  if (closesAt === null) throw new GateDateInvalid();
  const organizer = organizerOf(event);
  if (!organizer) throw new Error("Falta la cuenta de quien organiza para crear la puerta del evento.");
  const poolContract = await ensurePoolContract();
  const { contractId } = await presenceChain().pool.createGate(poolContract, { organizer, issuer: await getEventPublicKey(event.id), closesAt });
  await setGateContract(event.id, { contractId, poolContract, closesAt: new Date(closesAt * 1000).toISOString() });
  return contractId;
}

// ---------- Abrir el pozo ----------

/** Lo más que se deposita en un pozo desde el panel, en USDC de prueba. */
export const MAX_POOL_USDC = 100;
const MAX_PEOPLE = 1000;
/** Pasado esto, un depósito que la red no conoce no va a entrar nunca, y se puede mandar otro. */
const DEPOSIT_SETTLE_MS = (TX_TIMEOUT_SECONDS + 30) * 1000;

/** invited: la plata la va a poner quien auspicia, con el enlace que se le mandó (celular/invitacion.ts). */
export type OpenPoolResult = { ok: true } | { ok: false; error: "no_gate" | "closed" | "amounts" | "busy" | "usdc" | "organizer" | "network" | "invited" };

/** Un monto escrito a mano ("1.5" o "1,5"), en la unidad mínima. Null si no es un número con hasta dos decimales. */
function parseAmount(raw: unknown): bigint | null {
  const text = typeof raw === "string" ? raw.trim().replace(",", ".") : "";
  return /^\d{1,5}(\.\d{1,2})?$/.test(text) ? toStroops(text) : null;
}

export function parseTerms(input: Record<string, unknown>, mostUsdc: number): Pick<PoolTerms, "perPerson" | "maxPeople" | "advance"> | null {
  const perPerson = parseAmount(input.perPerson);
  const advance = parseAmount(input.advance);
  const maxPeople = input.maxPeople;
  if (!perPerson || advance === null || typeof maxPeople !== "number" || !Number.isInteger(maxPeople) || maxPeople < 1 || maxPeople > MAX_PEOPLE) return null;
  const total = perPerson * BigInt(maxPeople);
  return total <= toStroops(mostUsdc) && advance <= total ? { perPerson, maxPeople, advance } : null;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** El número del pozo que abrió un depósito ya mandado, o null si no entró ni va a entrar. */
async function settledDeposit(hash: string, settleMs: number): Promise<number | null> {
  for (const until = Date.now() + settleMs; ; ) {
    const outcome = await presenceChain().pool.openedBy(hash);
    if (typeof outcome === "number") return outcome;
    if (outcome === "failed" || Date.now() >= until) return null;
    await sleep(Math.min(2000, settleMs));
  }
}

/**
 * Abre el pozo del evento, o sigue con el que quedó a medias. Los montos (`perPerson` y `advance` en USDC, como texto, y
 * `maxPeople`) se pueden cambiar hasta que el depósito se manda. Ya abierto, no hace nada. Después hay que llamar a countPeople.
 */
export async function openEventPool(event: EventRecord, input: Record<string, unknown>, { settleMs = DEPOSIT_SETTLE_MS, mostUsdc = MAX_POOL_USDC } = {}): Promise<OpenPoolResult> {
  try {
    const outcome = await tryExclusive(`pool:${event.id}`, () => openLocked(event, input, settleMs, mostUsdc));
    return outcome === BUSY ? { ok: false, error: "busy" } : outcome;
  } catch (error) {
    console.warn(`[pozo] No se pudo abrir el pozo del evento ${event.id}: ${describeForLog(error)}`);
    if (error instanceof UsdcUnavailable) return { ok: false, error: "usdc" };
    // 207: la cuenta de quien organiza no puede recibir el anticipo.
    return { ok: false, error: error instanceof ContractError && error.rawCode === 207 ? "organizer" : "network" };
  }
}

async function openLocked(event: EventRecord, input: Record<string, unknown>, settleMs: number, mostUsdc: number): Promise<OpenPoolResult> {
  const gate = await getEventGate(event.id);
  if (!gate?.contractId || !gate.poolContract || !gate.closesAt) return { ok: false, error: "no_gate" };
  let pool = await getEventPool(event.id);
  if (isOpen(pool)) return { ok: true };
  if (await invitedTo(event.id)) return { ok: false, error: "invited" };
  if (!pool?.openTx) {
    if (Date.parse(gate.closesAt) <= Date.now()) return { ok: false, error: "closed" };
    const terms = parseTerms(input, mostUsdc);
    if (!terms) return { ok: false, error: "amounts" };
    const organizer = organizerOf(event);
    if (!organizer || !(await walletChain.hasTestTrustline(organizer))) return { ok: false, error: "organizer" };
    if (pool) await changePoolTerms(event.id, terms);
    else {
      const account = Keypair.random();
      await saveEventPool({ eventId: event.id, sponsor: account.publicKey(), secret: account.secret(), ...terms });
    }
    pool = (await getEventPool(event.id)) as EventPool;
  }

  const sponsor = Keypair.fromSecret(await sponsorSecret(event.id));
  const chain = presenceChain();
  if (pool.openTx) {
    const poolId = await settledDeposit(pool.openTx, settleMs);
    if (poolId !== null) {
      await markEventPool(event.id, { poolId });
      return { ok: true };
    }
    // No entró: la plata sigue en la cuenta, así que no se compra otra vez.
  } else await chain.pool.fund(sponsor, fromStroops(pool.perPerson * BigInt(pool.maxPeople)));

  const signer = keypairSigner(sponsor);
  let { station } = pool;
  if (station === null) {
    station = (await chain.gate.openStation(gate.contractId, signer)).station;
    await markEventPool(event.id, { station });
  }
  const { perPerson, maxPeople, advance } = pool;
  const { id } = await chain.pool.open(gate.poolContract, { gate: gate.contractId, station, perPerson, maxPeople, advance }, signer, {
    onSubmitted: (openTx) => markEventPool(event.id, { openTx }),
    onRejected: () => markEventPool(event.id, { openTx: null }),
  });
  await markEventPool(event.id, { poolId: id });
  return { ok: true };
}

// ---------- Lo que se muestra ----------

/** El auspicio por persona de un evento, para su panel. Los montos, en USDC. */
export interface SponsorshipState {
  /** none: todavía no se abrió. opening: se empezó y falta terminar. */
  status: "none" | "opening" | "open";
  /**
   * Quién autoriza los celulares de la puerta. panel: quien organiza, porque la plata es de una cuenta de prueba. sponsor: solo quien
   * auspicia, con la llave de su celular: el panel ya no puede.
   */
  authorizedBy: "panel" | "sponsor";
  /** El enlace para que la plata la ponga quien auspicia, si se lo invitó. `taken`: ya lo tomó un celular, y los montos quedaron fijos. */
  invite: { path: string; taken: boolean } | null;
  /** Si se le puede pasar a quien auspicia. En el evento de muestra no, y antes de la migración 044 tampoco. */
  canInvite: boolean;
  /** Hasta cuándo cuenta la puerta. */
  closesAt: string;
  /** El evento de muestra: cualquier celular que abra la puerta cuenta, sin que nadie lo autorice. */
  autoAuthorize: boolean;
  terms: { perPerson: number; maxPeople: number; advance: number } | null;
  /** La página pública del pozo. */
  path: string | null;
  /** Lo que dice la red. Null si no se le preguntó o no contestó. */
  numbers: Pick<PoolView, "people" | "maxPeople" | "released" | "pending" | "refund" | "closed"> | null;
  /** Personas leídas que esperan que se autorice el celular que las leyó. */
  waiting: number;
  /** Personas que ya se están contando, o que se van a volver a probar porque la red no contestó. */
  counting: number;
  scanners: Array<Pick<ScannerKey, "key" | "status"> & { letters: string }>;
}

export interface EventPoolNumbers {
  path: string;
  /** Null si la red no contestó. */
  view: PoolView | null;
  /** Si es el del evento de muestra. */
  sample: boolean;
  /** Quién tiene la llave de quien auspicia: una cuenta de prueba de este servidor, o esa persona en su celular. */
  heldBy: EventPool["heldBy"];
}

/** El pozo abierto de un evento, leído de la red. Null si no tiene. */
export async function eventPoolNumbers(eventId: string): Promise<EventPoolNumbers | null> {
  const [gate, pool] = await Promise.all([getEventGate(eventId), getEventPool(eventId)]);
  if (!gate?.poolContract || !isOpen(pool)) return null;
  const view = await readPool(gate.poolContract, String(pool.poolId)).catch((error: unknown) => {
    console.warn(`[pozo] No se pudo leer el pozo del evento ${eventId}: ${describeForLog(error)}`);
    return null;
  });
  return { path: `/pozo/${gate.poolContract}/${pool.poolId}`, view, sample: gate.autoAuthorize, heldBy: pool.heldBy };
}

/** Lo que muestra la tarjeta del panel, o null si el evento no tiene la puerta. Con `chain: false` no le pregunta nada a la red. */
export async function sponsorshipState(eventId: string, { chain = true } = {}): Promise<SponsorshipState | null> {
  const gate = await getEventGate(eventId);
  if (!gate?.contractId || !gate.closesAt) return null;
  const [pool, scanners, { waiting }, ready, read, invited, hasPhoneTables] = await Promise.all([
    getEventPool(eventId),
    listScannerKeys(eventId),
    presenceCounts(eventId),
    listReadyPresences(eventId),
    chain ? eventPoolNumbers(eventId) : null,
    invitedTo(eventId),
    phoneTablesReady(),
  ]);
  const open = isOpen(pool);
  // En el evento de muestra nadie tiene que autorizar nada: todo lo que falta se está contando.
  const counting = gate.autoAuthorize ? waiting : Math.min(waiting, new Set(ready.map((p) => p.passId)).size);
  const view = read?.view;
  const terms = pool ?? invited;
  return {
    status: open ? "open" : pool ? "opening" : "none",
    authorizedBy: invited || pool?.heldBy === "phone" ? "sponsor" : "panel",
    invite: invited?.token ? { path: invitePath(invited.token), taken: invited.account !== null } : null,
    canInvite: hasPhoneTables && !gate.autoAuthorize,
    closesAt: gate.closesAt,
    autoAuthorize: gate.autoAuthorize,
    terms: terms && { perPerson: fromStroops(terms.perPerson), maxPeople: terms.maxPeople, advance: fromStroops(terms.advance) },
    path: open ? `/pozo/${gate.poolContract}/${pool.poolId}` : null,
    numbers: view ? { people: view.people, maxPeople: view.maxPeople, released: view.released, pending: view.pending, refund: view.refund, closed: view.closed } : null,
    waiting: waiting - counting,
    counting,
    scanners: scanners.map(({ key, status }) => ({ key, status, letters: deviceLetters(key) })),
  };
}
