// In English: the scanner, on the server. It opens a station with its code, sends the phone what it needs to decide
// offline, and takes its queue to the contract, each scan once.
//
// El escáner del voluntario, del lado del servidor: abrir un puesto con su código (los códigos los
// emite el panel de quien organiza, src/server/panel.ts: uno por puesto), lo que el escáner baja
// (la clave pública del evento, su puesto y los pases con lo que traen y lo que ya usaron) y la
// sincronización de la cola: cada entrada y cada canje al contrato, firmados por la cuenta de
// puerta, con su espejo en la base. Lo usan las rutas de /api/scan.
import { createHash, randomUUID } from "node:crypto";
import type { ScanProof } from "../lib/presencia-lectura.ts";
import type { NoteResult, NoteStatus, ScanEvent, ScanItem, ScanItemResult, ScanItemStatus, ScanPassInfo, ScanSnapshot, ScanStation, ScanVia } from "../lib/escaner-api.ts";
import { GATE_STATION, MANUAL_SCANNER_PREFIX, STOCK_EXCEEDED, accountTag, manualScannerId, revocationTag } from "../lib/escaner-api.ts";
import { earliestIso, isRealIsoDate } from "../lib/fecha-iso.ts";
import { isValidPassId, parseQrPayload, type SignedPresence } from "../lib/qr-codec.ts";
import { verifyQrSignature } from "../lib/qr-verify.ts";
import { BUSY, LeaseLost, tryExclusive } from "./compartido.ts";
import { isFoodBenefit } from "./kit/plantillas.ts";
import { clientKey, noteStationGateFailure, scannerStationCodeAttempts } from "./limites.ts";
import { describeForLog } from "./log.ts";
import { lookupScanStation, type StationAccess } from "./panel.ts";
import { noteReading } from "./presencia/contar.ts";
import { presenceChain } from "./presencia/contrato.ts";
import { sampleStations } from "./presencia/muestra.ts";
import { registerScanner, scanGate } from "./presencia/puerta.ts";
import { eventCharacters } from "./personaje.ts";
import { gateOfPass } from "./presencia/tablas.ts";
import { getEventPublicKey } from "./qr-keys.ts";
import { getDb } from "./base/index.ts";
import { SCAN_SESSION_TTL_MS, isScannerRevoked, issueScanSession, markScannerSeen, readScanSession, reopenScanner, sessionFingerprint, type ScanSessionClaims } from "./sesion-escaner.ts";
import { normalizeStationCode, stationCodesExpired } from "../lib/station-code.ts";
import { ClientIdTaken, RevokedPass, InvalidScannedAt, type CheckIn, type EventRecord, type PassView, type Repo, type SyncMark } from "./repo.ts";
import { claimRoutePrize, isRoutePrize, recordVisit, StandsError, standScanVisits } from "./stands.ts";
import {
  PERMANENT_CONTRACT_ERRORS,
  TX_TIMEOUT_SECONDS,
  isContractError,
  rumboPass,
  transactionOutcome,
  type SubmitHooks,
  type TxOutcome,
} from "./stellar.ts";

// ---------- El puesto y lo que baja el escáner ----------

/**
 * El puesto que abre un código: la puerta, la mesa de su beneficio o el stand de quien auspicia, o la mesa
 * entera con sus opciones (los canjes que en el panel tienen la misma mesa). Un código de mesa, de canje o de
 * stand cuyo beneficio, mesa o stand no está no cae a la puerta: falla cerrado (lookupScanStation ya lo da por
 * inexistente; esto es la última puerta, por si llega igual).
 */
export function stationOf(access: StationAccess): ScanStation {
  if (access.kind === "stand") {
    if (!access.stand) throw new Error("El código es de un stand que ya no existe");
    return { id: access.stand.id, kind: "stand", name: access.stand.name, place: null };
  }
  if (access.kind === "mesa") {
    if (!access.mesaKey || access.mesaBenefits.length === 0) throw new Error("El código es de una mesa sin beneficios");
    return mesaDeEstacion(access.mesaKey, access.mesaBenefits);
  }
  if (access.kind === "benefit") {
    if (!access.benefit) throw new Error("El código es de una mesa cuyo beneficio ya no existe");
    return { id: access.benefit.id, kind: "benefit", name: access.benefit.name, place: access.benefit.station, food: isFoodBenefit(access.benefit) };
  }
  if (access.kind !== "gate") throw new Error("Tipo de puesto desconocido");
  return { ...GATE_STATION };
}

/** La mesa entera de unos canjes: el selector del escáner elige entre ellos cuál va a entregar. */
function mesaDeEstacion(key: string, benefits: StationAccess["mesaBenefits"]): ScanStation {
  const mesa = String(benefits[0].station);
  return {
    id: `mesa:${key}`,
    kind: "mesa",
    name: mesa,
    place: mesa,
    food: benefits.some(isFoodBenefit),
    options: benefits.map((b) => ({ id: b.id, name: b.name, ...(isFoodBenefit(b) ? { food: true } : {}) })),
  };
}

// Un puesto de comida (almuerzo, refrigerio, cena: isFoodBenefit, en kit/plantillas.ts) es el único que recibe la
// dieta de cada persona. Un beneficio "other" a secas (el café del auspiciante, una taza) no la necesita y no la ve.

/** Los puestos de un evento: la puerta y una mesa por cada beneficio que alguna entrada trae en el contrato. */
export async function scanStations(repo: Repo, eventId: string): Promise<ScanStation[]> {
  const [benefits, ticketTypes] = await Promise.all([repo.listBenefits(eventId), repo.listTicketTypes(eventId)]);
  const onChain = new Set<string>();
  for (const ticketType of ticketTypes) {
    for (const benefit of await repo.listTicketTypeBenefits(ticketType.id)) onChain.add(benefit.id);
  }
  const stations: ScanStation[] = [GATE_STATION];
  for (const benefit of benefits) {
    if (onChain.has(benefit.id)) stations.push({ id: benefit.id, kind: "benefit", name: benefit.name, place: benefit.station, food: isFoodBenefit(benefit) });
  }
  return stations;
}

function toScanEvent(event: EventRecord, stations: ScanStation[]): ScanEvent {
  return {
    id: event.id,
    slug: event.slug,
    name: event.name,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    timezone: event.timezone,
    place: event.venue ? `${event.venue}, ${event.place}` : event.place,
    stations,
  };
}

/**
 * Todo lo que el escáner necesita para decidir sin red: la clave pública del evento, su puesto y cada pase
 * activo con su nombre, si ya entró y, en una mesa, si trae el beneficio de esa mesa y si ya lo canjeó (según el
 * espejo: lo que algún escáner ya subió, aunque todavía no haya llegado al contrato). Si el evento tiene puerta de dos
 * firmas, también con qué comprobar el QR que firma el celular; `scannerKey` es la llave que mandó este escáner.
 */
export async function buildSnapshot(repo: Repo, access: StationAccess, scannerKey?: unknown): Promise<ScanSnapshot> {
  const event = access.event;
  if (access.kind === "stand" && access.stand) return await buildStandSnapshot(repo, access);
  // Todo por lote: con trescientos pases son las mismas consultas que con diez.
  const [stations, passes, benefitsOf, checkIns, redemptions, characters] = await Promise.all([
    scanStations(repo, event.id),
    repo.listPassesWithPerson(event.id),
    repo.listPassBenefitsByEvent(event.id),
    repo.listCheckIns(event.id),
    repo.listRedemptions(event.id),
    access.kind === "gate" ? eventCharacters(event.id) : null,
  ]);

  const checkedIn = new Map<string, string>();
  const printed = new Set<string>();
  for (const checkIn of checkIns) {
    if (checkIn.via === "printed" && !checkIn.duplicate) printed.add(checkIn.passId);
    const previous = checkedIn.get(checkIn.passId);
    if (!previous || checkIn.scannedAt < previous) checkedIn.set(checkIn.passId, checkIn.scannedAt);
  }
  const redeemed = new Map<string, Record<string, string>>();
  for (const redemption of redemptions) {
    const byBenefit = redeemed.get(redemption.passId) ?? {};
    const previous = byBenefit[redemption.benefitId];
    if (!previous || redemption.scannedAt < previous) byBenefit[redemption.benefitId] = redemption.scannedAt;
    redeemed.set(redemption.passId, byBenefit);
  }

  const station = stationOf(access);
  const [types, teams, gate] = await Promise.all([repo.listTicketTypes(event.id), repo.listPassTeams(event.id), scanGate(event.id, station.kind === "gate" ? { scannerKey } : null)]);
  const kindOfType = new Map(types.map((t) => [t.id, t.credentialKind] as const));
  const gated = new Set(types.filter((t) => gate?.passes.includes(t.contractId ?? "")).map((t) => t.id));
  const teamOf = new Map(teams.map((t) => [t.passId, t.team.name] as const));

  // Cada puesto baja de cada pase solo lo que necesita para decidir: la puerta, si entró; una mesa, si trae su
  // beneficio y si ya lo canjeó. Ni los demás beneficios (quién ganó un sorteo), ni los demás canjes con su hora,
  // ni la dieta de quien no come en esa mesa viajan a un celular que no los necesita.
  const options = station.kind === "mesa" ? access.mesaBenefits : access.benefit ? [access.benefit] : [];
  const here = new Set(options.map((b) => b.id));
  const food = new Set(options.filter(isFoodBenefit).map((b) => b.id));
  const infos: ScanPassInfo[] = [];
  for (const { pass, person } of passes) {
    if (pass.revokedAt) {
      (station.revoked ??= []).push(revocationTag(station.id, pass.id));
      // Y de la cuenta: el QR que firma el celular trae el número de pase sin firmar, y con otro número no se la reconocería.
      if (pass.account && gated.has(pass.ticketTypeId)) station.revoked.push(revocationTag(station.id, accountTag(pass.account)));
      continue;
    }
    if (pass.status === "pending") continue;
    const granted = (benefitsOf.get(pass.id) ?? []).map((b) => b.id);
    const benefits = granted.filter((id) => here.has(id));
    const redeemedAll = redeemed.get(pass.id) ?? {};
    const redeemedHere = Object.fromEntries(Object.entries(redeemedAll).filter(([id]) => here.has(id)));
    infos.push({
      ...(characters?.has(pass.id) ? { characterCode: characters.get(pass.id) } : {}),
      id: pass.id,
      name: person.name,
      benefits,
      checkedInAt: pass.checkedInAt ?? checkedIn.get(pass.id) ?? null,
      ...(station.kind === "gate" && gate && printed.has(pass.id) ? { printedEntry: true as const } : {}),
      redeemed: redeemedHere,
      credential: kindOfType.get(pass.ticketTypeId) ?? "attendee",
      team: teamOf.get(pass.id) ?? null,
      // La dieta solo baja a un puesto de comida, y solo de quien come en esa mesa.
      diet: benefits.some((id) => food.has(id)) ? pass.diet : null,
      ...(pass.account && gated.has(pass.ticketTypeId) ? { accountTag: accountTag(pass.account) } : {}),
    });
  }

  // Si el beneficio del puesto tiene tope (150 poleras): cuántas quedan, según lo que algún escáner ya subió, y
  // por cuántas se pasó si dos mesas sin red entregaron de más (el tope no se recorta a cero en silencio).
  const stockOf = (id: string, total: number | null): ScanSnapshot["stock"] => {
    if (total == null) return null;
    const used = new Set(redemptions.filter((r) => r.benefitId === id && !r.duplicate).map((r) => r.passId));
    return { total, left: Math.max(0, total - used.size), over: Math.max(0, used.size - total) };
  };
  const stock = access.benefit ? stockOf(station.id, access.benefit.stock) : null;
  for (const option of station.options ?? []) {
    option.stock = stockOf(option.id, options.find((b) => b.id === option.id)?.stock ?? null);
  }

  return { event: toScanEvent(event, stations), station, publicKey: access.publicKey, passes: infos, generatedAt: new Date().toISOString(), stock, ...(gate ? { gate } : {}), ...(gate?.sample ? { sampleStations: await sampleStations(event.id, access.benefits) } : {}) };
}

/**
 * La foto de un stand. A diferencia de la puerta y las mesas, NO trae la lista de asistentes: a quien auspicia
 * solo le llegan las personas que ya pasaron por su stand, y su nombre únicamente si aceptaron compartir su
 * contacto. Así un auspiciante no se lleva el listado entero del evento en el celular.
 */
async function buildStandSnapshot(repo: Repo, access: StationAccess): Promise<ScanSnapshot> {
  const stand = access.stand as NonNullable<StationAccess["stand"]>;
  const station = stationOf(access);
  const priorVisits = await standScanVisits(stand.id);
  const revoked = await repo.listRevokedPassIds(access.event.id);
  const gate = await scanGate(access.event.id, null);
  // La consulta de bajas se hace después de leer las visitas: también cubre una baja entre ambas.
  const excluded = new Set(revoked);
  const visits = priorVisits.filter((v) => !excluded.has(v.passId));
  if (revoked.length) station.revoked = revoked.map((id) => revocationTag(station.id, id));
  const passes: ScanPassInfo[] = visits.map((v) => ({
    id: v.passId,
    name: v.name ?? "",
    benefits: [],
    checkedInAt: null,
    redeemed: {},
    visited: { [stand.id]: v.at },
  }));
  return {
    event: toScanEvent(access.event, [station]),
    station,
    publicKey: access.publicKey,
    passes,
    stand: { visits },
    generatedAt: new Date().toISOString(),
    ...(gate ? { gate } : {}),
  };
}

// ---------- La sincronización ----------

/** Los errores del contrato con los que no tiene sentido volver a intentar (el panel los cuenta como rechazados, no como pendientes). */
const PERMANENT_ERRORS: ReadonlySet<string> = PERMANENT_CONTRACT_ERRORS;

/**
 * Cuánto después de inscribirse alguien, la red puede contestar que no tiene credencial porque se le preguntó a un nodo atrasado. El
 * registro no se rechaza: se vuelve a intentar.
 */
const JUST_REGISTERED_MS = 2 * 60_000;
const NOT_SEEN_YET = "la red todavía no ve esta credencial, se reintenta";
const isTooSoon = (error: unknown, { txHash, activatedAt }: PassView["pass"]): boolean =>
  isContractError(error, "NoPass") && txHash !== null && activatedAt !== null && Date.now() - Date.parse(activatedAt) < JUST_REGISTERED_MS;

const URL_RE = /\bhttps?:\/\/\S+/gi;

/**
 * Lo que se guarda en el espejo y se le dice al escáner de un error: el nombre del error del contrato, si lo tiene
 * (es parte de la interfaz: el escáner lo cuenta y el panel lo reconoce), y de cualquier otro (la red, la base, el
 * servidor) un texto genérico. El detalle va al registro del servidor, sin correos ni enlaces: el texto crudo del
 * nodo o de la base no es para la pantalla de un voluntario ni para quedar en una fila.
 */
function describe(error: unknown): string {
  if (isContractError(error) && error.errorName) return error.errorName;
  console.error(`[escaner] No se pudo sincronizar un registro: ${describeForLog(error).replace(URL_RE, "[enlace]").slice(0, 500)}`);
  return isContractError(error) ? "la red no confirmó el registro, se reintenta" : "no se pudo registrar en el servidor, se reintenta";
}

/**
 * Lo que la sincronización necesita de la red: marcar la entrada y el canje (avisando el hash de la
 * transacción apenas se manda) y saber cómo terminó una transacción mandada. Las pruebas usan otra.
 */
export interface ScanChain {
  checkIn(contractId: string, account: string, hooks: SubmitHooks): Promise<{ hash: string }>;
  redeem(contractId: string, account: string, benefit: number, hooks: SubmitHooks): Promise<{ hash: string }>;
  outcome(hash: string): Promise<TxOutcome>;
}

/**
 * La red de prueba de verdad, con la cuenta de puerta. Si el contrato de la credencial obedece a una puerta de dos
 * firmas, la entrada y el canje pasan por ella: con los mismos errores, y sin que nadie más lo note.
 */
export const networkChain: ScanChain = {
  async checkIn(contractId, account, hooks) {
    const gate = await gateOfPass(contractId);
    return gate ? presenceChain().gate.admit(gate, contractId, account, hooks) : rumboPass.checkIn(contractId, account, hooks);
  },
  async redeem(contractId, account, benefit, hooks) {
    const gate = await gateOfPass(contractId);
    return gate ? presenceChain().gate.redeem(gate, contractId, account, benefit, hooks) : rumboPass.redeem(contractId, account, benefit, hooks);
  },
  outcome: (hash) => transactionOutcome(hash),
};

/**
 * Cuánto puede tardar en entrar una transacción ya mandada: lo que vale (TX_TIMEOUT_SECONDS) y un margen.
 * Pasado eso, si la red no la conoce, no va a entrar nunca y se puede mandar otra.
 */
export const TX_SETTLE_MS = (TX_TIMEOUT_SECONDS + 30) * 1000;

/**
 * Qué pasó con la transacción que un intento anterior mandó por este registro y no llegó a confirmar:
 * entró (el registro está hecho, con ese hash), todavía puede entrar (hay que esperar antes de mandar
 * otra, o quedarían dos y la segunda parecería un doble) o no entró ni va a entrar.
 */
async function previousAttempt(row: CheckIn, chain: ScanChain): Promise<"none" | "landed" | "pending" | "dead"> {
  if (!row.txHash) return "none";
  const outcome = await chain.outcome(row.txHash);
  if (outcome === "success") return "landed";
  if (outcome === "failed") return "dead";
  const sentAt = row.txSentAt ? Date.parse(row.txSentAt) : 0;
  return Date.now() - sentAt < TX_SETTLE_MS ? "pending" : "dead";
}

/**
 * Lleva al contrato lo que el escáner registró, en orden: primero las entradas, después los canjes,
 * cada grupo por hora de lectura. Cada registro es una transacción firmada por la puerta y pagada
 * por el servidor; su espejo queda en la base con el clientId, así reintentar no duplica.
 * Un código de puerta solo registra entradas y el de una mesa solo canjes de sus opciones: lo demás
 * se rechaza.
 *
 * Salen hasta `lanes` a la vez (sendingLanes en stellar.ts); con una, de a uno, en ese mismo orden. Lo de una misma
 * persona y lo de un mismo clientId no va nunca a la vez: espera su turno. Contesta en el orden de siempre.
 */
export async function processScanItems(
  repo: Repo,
  event: EventRecord,
  station: SyncStation,
  items: ScanItem[],
  chain: ScanChain = networkChain,
  lanes = 1,
): Promise<ScanItemResult[]> {
  const order: Record<ScanItem["action"], number> = { checkin: 0, redeem: 1, visit: 2, presence: 3 };
  const ordered = [...items].sort((a, b) => {
    if (a.action !== b.action) return order[a.action] - order[b.action];
    return a.scannedAt.localeCompare(b.scannedAt);
  });
  const results: ScanItemResult[] = [];
  const waiting = [...ordered.keys()];
  const busy = new Set<string>();
  const lane = async () => {
    for (;;) {
      const next = waiting.findIndex((i) => !busy.has(ordered[i].passId) && !busy.has(ordered[i].clientId));
      // Lo que quede es de alguien que está yendo por otro carril, y ese mismo carril lo toma al terminar.
      if (next < 0) return;
      const [place] = waiting.splice(next, 1);
      const item = ordered[place];
      busy.add(item.passId).add(item.clientId);
      results[place] = await processOne(repo, event, station, item, chain);
      busy.delete(item.passId);
      busy.delete(item.clientId);
    }
  };
  await Promise.all(Array.from({ length: lanes }, lane));
  return results;
}

function belongsToStation(station: ScanStation, item: ScanItem): boolean {
  if (station.kind === "gate") return item.action === "checkin" || item.action === "presence";
  if (station.kind === "stand") return item.action === "visit";
  // En una mesa entera vale un canje de cualquiera de sus opciones (el escáner elige cuál entrega); nada más.
  if (station.kind === "mesa") return item.action === "redeem" && item.benefitId !== null && (station.options ?? []).some((o) => o.id === item.benefitId);
  return item.action === "redeem" && item.benefitId === station.id;
}

/**
 * Cuánto puede estar atrasada la hora de una lectura: hasta un día antes del inicio del evento (o de ahora, si
 * el evento todavía no empezó: la prueba del escáner la víspera vale). Más atrás es una constancia inventada,
 * no una cola que subió tarde. Y adelantada, diez minutos: el escáner marca la hora con el reloj corregido por
 * el servidor, así que más que eso es un reloj roto o un dato inventado.
 */
export const SCANNED_AT_PAST_MS = 24 * 60 * 60 * 1000;
export const SCANNED_AT_FUTURE_MS = 10 * 60 * 1000;

/** Si la hora de la lectura cae dentro de lo posible para ese evento, según el reloj del servidor. */
export function isScannedAtInRange(scannedAt: string, event: Pick<EventRecord, "startsAt">, now: number = Date.now()): boolean {
  const at = Date.parse(scannedAt);
  const starts = Date.parse(event.startsAt);
  const floor = (Number.isFinite(starts) ? Math.min(starts, now) : now) - SCANNED_AT_PAST_MS;
  return Number.isFinite(at) && at >= floor && at <= now + SCANNED_AT_FUTURE_MS;
}

async function processOne(repo: Repo, event: EventRecord, station: SyncStation, item: ScanItem, chain: ScanChain): Promise<ScanItemResult> {
  const result = (status: ScanItemStatus, txHash: string | null = null, error: string | null = null): ScanItemResult => ({
    clientId: item.clientId,
    status,
    txHash,
    error,
  });
  if (!belongsToStation(station, item)) return result("rejected", null, "fuera del puesto");
  // Una hora imposible (el reloj de un celular en otro año, una constancia de antes del evento) no entra al espejo.
  if (!isScannedAtInRange(item.scannedAt, event)) return result("rejected", null, "hora de la lectura fuera de rango");
  // El mismo clientId no va dos veces a la vez al contrato: si otro pedido (de esta instancia o de otra) lo está
  // mandando, este vuelve a la cola del escáner y se reintenta. Lo mismo si el turno se perdió a mitad de camino.
  try {
    const outcome = await tryExclusive(`scan:${item.clientId}`, () => syncItem(repo, event, station, item, chain));
    return outcome === BUSY ? result("retry", null, "en curso") : outcome;
  } catch (error) {
    if (error instanceof LeaseLost) return result("retry", null, "en curso");
    // La base no contestó al tomar el turno: se reintenta este, sin perder la respuesta de los que van al lado.
    return result("retry", null, describe(error));
  }
}

async function syncItem(repo: Repo, event: EventRecord, station: SyncStation, item: ScanItem, chain: ScanChain): Promise<ScanItemResult> {
  const result = (status: ScanItemStatus, txHash: string | null = null, error: string | null = null): ScanItemResult => ({
    clientId: item.clientId,
    status,
    txHash,
    error,
  });
  try {
    // Primero la lectura misma, antes de mirar nada del pase: el QR que leyó el escáner tiene que ser auténtico y
    // de ese pase (o la entrada venir marcada a mano en la puerta). Así la respuesta no cuenta qué ids de pase
    // existen, y con un código de puesto no se registra nada de una credencial que nunca pasó por ahí.
    const read = await verifiedRead(repo, event, station, item);
    if (!read) return result("rejected", null, UNVERIFIED_READ);
    // Los stands viven en la base, no en el contrato: no piden cuenta ni contrato.
    if (item.action === "visit") return await syncVisit(repo, item, station, read);
    const view = await repo.getPassView(item.passId);
    // Un mismo mensaje para un pase que no existe, uno de otro evento y uno sin activar: la respuesta no distingue.
    if (!view || view.event.id !== event.id || view.pass.status === "pending") return result("rejected", null, UNKNOWN_PASS);
    if (station.permitsQueued && !station.permitsQueued(item, view)) return result("rejected", null, UNKNOWN_PASS);
    // El premio de la ruta también vive en la base.
    if (item.action === "redeem" && item.benefitId && (await isRoutePrize(event.id, item.benefitId))) return await syncRoutePrize(repo, event, item, view, read);
    if (!view.pass.account) return result("rejected", null, UNKNOWN_PASS);
    if (!view.contractId) return result("rejected", null, "evento sin contrato");
    if (item.action === "redeem") return await syncRedeem(repo, event, item, view, view.contractId, chain, read);
    if (item.action === "presence") {
      if (view.pass.revokedAt || !read.signed || !item.proof) return result("rejected", null, UNVERIFIED_READ);
      const entries = await repo.listCheckInsForPass(item.passId);
      // Haber leído la impresa es lo que deja releer, también si fue un doble: esa persona ya había entrado por otra puerta, y esta no lo sabía.
      const printed = entries.filter((row) => row.via === "printed" && Date.parse(row.scannedAt) <= Date.parse(item.scannedAt));
      // Nunca admitir desde una relectura: antes tiene que estar en la red una entrada suya, la impresa o la otra. Un doble dice que está.
      if (printed.length === 0 || !entries.some((row) => row.synced || row.duplicate)) {
        return printed.some((row) => !row.error || !PERMANENT_ERRORS.has(row.error)) ? result("retry", null, "en curso") : result("rejected", null, UNVERIFIED_READ);
      }
      const status = await noteReading(event.id, item, read.signed);
      return result(status, null, status === "rejected" ? UNVERIFIED_READ : null);
    }
    const entry = await syncCheckIn(repo, event, item, view, view.contractId, chain, read);
    // Se guarda para contarla recién cuando la entrada ya está en la red: contar también marca la entrada, y si fuera
    // antes, esta misma volvería como un doble. Una que se reintenta trae otra vez sus firmas.
    if (read.signed && (entry.status === "synced" || entry.status === "duplicate")) await noteReading(event.id, item, read.signed);
    return entry;
  } catch (error) {
    if (error instanceof RevokedPass) return result("rejected", null, UNKNOWN_PASS);
    // Un clientId de otro registro no se reintenta: con el mismo id el servidor no daría nunca otra cosa.
    if (error instanceof ClientIdTaken) return result("rejected", null, "clientId de otro registro");
    // La capa de datos vuelve a mirar la hora antes de escribir: una que no existe tampoco se reintenta.
    if (error instanceof InvalidScannedAt) return result("rejected", null, "hora de la lectura fuera de rango");
    return result("retry", null, describe(error));
  }
}

/** Lo que se contesta por un pase que no existe, es de otro evento o todavía no se activó: lo mismo en los tres casos. */
export const UNKNOWN_PASS = "pase desconocido o sin activar";
/** Lo que se contesta por una lectura sin su QR, con un QR que no cierra o con el QR de otro pase: lo mismo en los tres casos. */
export const UNVERIFIED_READ = "lectura sin credencial verificada";

/** Lo que el servidor comprobó de una lectura: cómo se leyó la credencial y con qué id de escáner queda en el espejo. */
interface VerifiedRead {
  via: ScanVia;
  scannerId: string;
  /** Lo que firmó el celular de la persona, ya comparado con su credencial. */
  signed?: SignedPresence;
}

/** El prefijo "manual:puerta:" del id de escáner lo pone el servidor: lo que venga del cliente se saca. */
function plainScannerId(scannerId: string): string {
  let id = scannerId;
  while (id.startsWith(MANUAL_SCANNER_PREFIX)) id = id.slice(MANUAL_SCANNER_PREFIX.length);
  return id;
}

/**
 * Vuelve a comprobar el QR que leyó el escáner (el del celular o el impreso) con la clave pública del evento: tiene
 * que ser auténtico y de ese mismo pase. Sin eso, con el código de un puesto bastaría un id de pase (ocho letras,
 * por ejemplo de la lista del sorteo) para registrar entradas, canjes o visitas de alguien que nunca pasó, subir el
 * ranking de la ruta y hasta ganar su premio. La ventana de tiempo no se exige: la cola puede subir la lectura
 * mucho después. De ahí sale cómo se leyó (el del celular o el impreso). Sin QR solo vale la entrada marcada a mano
 * en la puerta, con el código (o la sesión) de la Puerta: queda como "manual", con el id de escáner que lo dice.
 * El QR que firma el celular no firma de qué pase es: ahí la cuenta y el contrato tienen que ser los de ese pase, o
 * alguien entraría, canjearía o visitaría un stand con el número de otra persona.
 * Null si la lectura no se puede dar por buena.
 */
async function verifiedRead(repo: Repo, event: EventRecord, station: ScanStation, item: ScanItem): Promise<VerifiedRead | null> {
  const scannerId = plainScannerId(item.scannerId);
  if (item.qr) {
    const gate = parseQrPayload(item.qr)?.via === "signed" ? await scanGate(event.id, null) : undefined;
    const qr = await verifyQrSignature(item.qr, await getEventPublicKey(event.id), gate);
    if (!qr.ok || qr.passId !== item.passId) return null;
    if (!qr.signed) return { via: qr.via, scannerId };
    const view = await repo.getPassView(item.passId);
    if (view?.pass.account !== qr.signed.account || view.contractId !== qr.signed.pass) return null;
    return { via: qr.via, scannerId, signed: qr.signed };
  }
  if (item.via === "manual" && station.kind === "gate" && item.action === "checkin") return { via: "manual", scannerId: manualScannerId(scannerId) };
  return null;
}

/**
 * La visita a un stand: un sello por persona y stand, solo en la base. Repetir la visita (otro escáner del mismo
 * stand, o la misma lectura que se reintenta) deja el mismo sello, así que siempre queda "sincronizada": una visita
 * repetida no es un doble que haya que revisar. El permiso para compartir el contacto arranca sin responder.
 */
async function syncVisit(repo: Repo, item: ScanItem, station: ScanStation, read: VerifiedRead): Promise<ScanItemResult> {
  try {
    await recordVisit({ standId: station.id, passId: item.passId, clientId: item.clientId, scannerId: read.scannerId, scannedAt: item.scannedAt, via: read.via }, repo);
  } catch (error) {
    if (error instanceof StandsError) return { clientId: item.clientId, status: "rejected", txHash: null, error: "stand o pase desconocido" };
    throw error;
  }
  return { clientId: item.clientId, status: "synced", txHash: null, error: null };
}

/**
 * El canje del premio de la ruta. No está en el contrato (la ruta es de la base), así que "una sola vez" lo
 * garantiza la base: claimRoutePrize marca el primer canje de esa persona de un solo golpe, y el segundo,
 * aunque llegue de otro escáner, queda como doble para revisar. Hay que haber ganado el premio.
 */
async function syncRoutePrize(repo: Repo, event: EventRecord, item: ScanItem, view: PassView, read: VerifiedRead): Promise<ScanItemResult> {
  const benefit = view.benefits.find((b) => b.id === item.benefitId);
  if (!benefit) return { clientId: item.clientId, status: "rejected", txHash: null, error: "la credencial todavía no ganó este premio" };
  const row = await repo.recordRedemption({
    clientId: item.clientId,
    eventId: event.id,
    passId: view.pass.id,
    benefitId: benefit.id,
    scannerId: read.scannerId,
    scannedAt: item.scannedAt,
    via: read.via,
  });
  if (row.synced) return { clientId: item.clientId, status: "synced", txHash: null, error: null };
  if (row.duplicate) return { clientId: item.clientId, status: "duplicate", txHash: null, error: row.error };
  if (await claimRoutePrize(row.id)) {
    await repo.markRedemption(row.id, { synced: true, error: null });
    return { clientId: item.clientId, status: "synced", txHash: null, error: null };
  }
  await repo.markRedemption(row.id, { duplicate: true, error: "AlreadyRedeemed" });
  return { clientId: item.clientId, status: "duplicate", txHash: null, error: "AlreadyRedeemed" };
}

/** Guarda en el espejo el hash de la transacción apenas se manda, antes de saber cómo termina. */
function rememberSent(mark: (id: string, m: SyncMark) => Promise<unknown>, id: string): SubmitHooks {
  return {
    onSubmitted: async (hash) => {
      await mark(id, { txHash: hash, txSentAt: new Date().toISOString() });
    },
    // La red estaba ocupada y no la tomó: esa transacción no entró ni va a entrar, el próximo intento no tiene que esperarla.
    onRejected: async () => {
      await mark(id, { txHash: null, txSentAt: null });
    },
  };
}

/** La fila de una entrada en el espejo: la misma desde anotar y desde el sync, así el sync encuentra la que anotó la puerta. */
function recordCheckInRow(repo: Repo, event: EventRecord, item: ScanItem, view: PassView, read: Pick<CheckIn, "via" | "scannerId">): Promise<CheckIn> {
  return repo.recordCheckIn({ clientId: item.clientId, eventId: event.id, passId: view.pass.id, scannerId: read.scannerId, scannedAt: item.scannedAt, via: read.via });
}

/**
 * Solo para la recuperación local: vuelve a leer una fila persistida del evento, bajo el mismo turno
 * que /sync. No acepta lecturas nuevas ni inventa QR, horas o entradas. La autenticidad ya se comprobó
 * al guardar la fila; el cliente público sigue pasando por verifiedRead y los permisos del puesto.
 */
export async function syncPersistedScan(repo: Repo, event: EventRecord, source: CheckIn, action: "checkin" | "redeem", chain: ScanChain): Promise<ScanItemResult> {
  const result = (status: ScanItemStatus, error: string | null, txHash: string | null = null): ScanItemResult => ({ clientId: source.clientId ?? "", status, txHash, error });
  if (source.eventId !== event.id) return result("rejected", "registro de otro evento");
  if (!source.clientId) return result("rejected", "registro sin clientId");
  try {
    const outcome = await tryExclusive(`scan:${source.clientId}`, async () => {
      const rows = action === "checkin" ? await repo.listCheckInsForPass(source.passId) : await repo.listRedemptionsForPass(source.passId);
      const row = rows.find((r) => r.id === source.id && r.eventId === event.id && r.clientId === source.clientId);
      if (!row) return result("rejected", "registro inexistente en el evento");
      if (row.synced) return result("synced", null, row.txHash);
      if (row.duplicate) return result("duplicate", row.error, row.txHash);
      if (row.error && PERMANENT_ERRORS.has(row.error)) return result("rejected", row.error, row.txHash);
      const view = await repo.getPassView(row.passId);
      if (!view || view.event.id !== event.id || view.pass.status === "pending" || !view.pass.account) return result("rejected", UNKNOWN_PASS);
      if (!view.contractId) return result("rejected", "evento sin contrato");
      const benefitId = "benefitId" in row ? String(row.benefitId) : null;
      // Los premios de ruta no se mandan al contrato: esta herramienta no los fuerza ni los convierte.
      if (benefitId && await isRoutePrize(event.id, benefitId)) return result("rejected", "premio de ruta: revisar en el panel");
      const item: ScanItem = { clientId: source.clientId as string, action, passId: row.passId, benefitId, scannedAt: row.scannedAt, scannerId: row.scannerId ?? "" };
      return action === "checkin"
        ? syncCheckIn(repo, event, item, view, view.contractId, chain, row)
        : syncRedeem(repo, event, item, view, view.contractId, chain, row);
    });
    return outcome === BUSY ? result("retry", "en curso") : outcome;
  } catch (error) {
    if (error instanceof LeaseLost) return result("retry", "en curso");
    if (error instanceof ClientIdTaken) return result("rejected", "clientId de otro registro");
    if (error instanceof InvalidScannedAt) return result("rejected", "hora de la lectura fuera de rango");
    return result("retry", describe(error));
  }
}

async function syncCheckIn(repo: Repo, event: EventRecord, item: ScanItem, view: PassView, contractId: string, chain: ScanChain, read: Pick<CheckIn, "via" | "scannerId">): Promise<ScanItemResult> {
  const account = view.pass.account as string;
  const row = await recordCheckInRow(repo, event, item, view, read);
  if (row.synced) return { clientId: item.clientId, status: "synced", txHash: row.txHash, error: null };
  if (row.duplicate) return { clientId: item.clientId, status: "duplicate", txHash: row.txHash, error: row.error };

  const done = async (hash: string): Promise<ScanItemResult> => {
    await repo.markCheckIn(row.id, { synced: true, txHash: hash, error: null });
    // La hora de entrada de la credencial: la de la lectura, o la de llegada al servidor si el escáner iba adelantado.
    if (view.pass.status !== "checked_in") await repo.updatePass(view.pass.id, { status: "checked_in", checkedInAt: earliestIso(row.scannedAt, row.receivedAt) });
    return { clientId: item.clientId, status: "synced", txHash: hash, error: null };
  };
  // Un intento anterior mandó su transacción y no supo cómo terminó: se le pregunta a la red antes de mandar otra.
  const previous = row.txHash;
  const before = await previousAttempt(row, chain);
  if (before === "landed") return done(previous as string);
  if (before === "pending") return { clientId: item.clientId, status: "retry", txHash: null, error: "en curso" };

  try {
    const tx = await chain.checkIn(contractId, account, rememberSent((id, m) => repo.markCheckIn(id, m), row.id));
    return await done(tx.hash);
  } catch (error) {
    if (isContractError(error, "AlreadyCheckedIn")) {
      // Antes de llamarlo doble: puede ser la transacción de este mismo registro, que entró tarde.
      if (previous && (await chain.outcome(previous)) === "success") return done(previous);
      // Otro puesto ya marcó la entrada en el contrato: doble, a revisar en el panel.
      await repo.markCheckIn(row.id, { duplicate: true, error: error.errorName });
      if (view.pass.status !== "checked_in") await repo.updatePass(view.pass.id, { status: "checked_in" });
      return { clientId: item.clientId, status: "duplicate", txHash: null, error: error.errorName };
    }
    if (isTooSoon(error, view.pass)) {
      await repo.markCheckIn(row.id, { error: NOT_SEEN_YET });
      return { clientId: item.clientId, status: "retry", txHash: null, error: NOT_SEEN_YET };
    }
    if (isContractError(error) && error.errorName && PERMANENT_ERRORS.has(error.errorName)) {
      await repo.markCheckIn(row.id, { error: error.errorName });
      return { clientId: item.clientId, status: "rejected", txHash: null, error: error.errorName };
    }
    const text = describe(error);
    await repo.markCheckIn(row.id, { error: text });
    return { clientId: item.clientId, status: "retry", txHash: null, error: text };
  }
}

async function syncRedeem(repo: Repo, event: EventRecord, item: ScanItem, view: PassView, contractId: string, chain: ScanChain, read: Pick<CheckIn, "via" | "scannerId">): Promise<ScanItemResult> {
  const account = view.pass.account as string;
  const benefit = item.benefitId ? view.benefits.find((b) => b.id === item.benefitId) : undefined;
  if (!item.benefitId || !benefit) return { clientId: item.clientId, status: "rejected", txHash: null, error: "la entrada no incluye ese beneficio" };
  if (benefit.chainIndex === null) return { clientId: item.clientId, status: "rejected", txHash: null, error: "beneficio sin lugar en el contrato" };
  const chainIndex = benefit.chainIndex;
  const row = await repo.recordRedemption({
    clientId: item.clientId,
    eventId: event.id,
    passId: view.pass.id,
    benefitId: benefit.id,
    scannerId: read.scannerId,
    scannedAt: item.scannedAt,
    via: read.via,
  });
  // El tope no se puede hacer cumplir desde acá: cada mesa decide sin red y la polera ya se entregó. Si con este canje
  // se pasó, queda sincronizado igual, con el aviso STOCK_EXCEEDED, que el escáner muestra y el panel cuenta.
  const warning = benefit.stock !== null && (row.used ?? 0) > benefit.stock ? STOCK_EXCEEDED : null;
  if (row.synced) return { clientId: item.clientId, status: "synced", txHash: row.txHash, error: warning };
  if (row.duplicate) return { clientId: item.clientId, status: "duplicate", txHash: row.txHash, error: row.error };

  const done = async (hash: string): Promise<ScanItemResult> => {
    await repo.markRedemption(row.id, { synced: true, txHash: hash, error: null });
    return { clientId: item.clientId, status: "synced", txHash: hash, error: warning };
  };
  const previous = row.txHash;
  const before = await previousAttempt(row, chain);
  if (before === "landed") return done(previous as string);
  if (before === "pending") return { clientId: item.clientId, status: "retry", txHash: null, error: "en curso" };

  try {
    const tx = await chain.redeem(contractId, account, chainIndex, rememberSent((id, m) => repo.markRedemption(id, m), row.id));
    return await done(tx.hash);
  } catch (error) {
    if (isContractError(error, "AlreadyRedeemed")) {
      // Antes de llamarlo doble: puede ser la transacción de este mismo canje, que entró tarde.
      if (previous && (await chain.outcome(previous)) === "success") return done(previous);
      await repo.markRedemption(row.id, { duplicate: true, error: error.errorName });
      return { clientId: item.clientId, status: "duplicate", txHash: null, error: error.errorName };
    }
    if (isContractError(error, "NotCheckedIn")) {
      // La entrada la registró otro puesto que todavía no sincronizó: se vuelve a intentar después.
      await repo.markRedemption(row.id, { error: error.errorName });
      return { clientId: item.clientId, status: "retry", txHash: null, error: error.errorName };
    }
    if (isTooSoon(error, view.pass)) {
      await repo.markRedemption(row.id, { error: NOT_SEEN_YET });
      return { clientId: item.clientId, status: "retry", txHash: null, error: NOT_SEEN_YET };
    }
    if (isContractError(error) && error.errorName && PERMANENT_ERRORS.has(error.errorName)) {
      await repo.markRedemption(row.id, { error: error.errorName });
      return { clientId: item.clientId, status: "rejected", txHash: null, error: error.errorName };
    }
    const text = describe(error);
    await repo.markRedemption(row.id, { error: text });
    return { clientId: item.clientId, status: "retry", txHash: null, error: text };
  }
}

// ---------- Anotar la entrada o admitir el canje, sin ir a la cadena ----------

/** Lo que contesta anotar a un registro que no es una entrada ni un canje (una visita a un stand). */
export const ONLY_CHECKINS = "solo entradas y canjes";

/**
 * POST /api/scan/anotar, sin ir a la cadena, con las mismas comprobaciones que el sync (el puesto, la hora, la
 * lectura verificada, el pase del evento, activo, con cuenta y contrato). Lo que el sync rechazaría, acá tampoco se
 * escribe, y el sync de después encuentra la fila por su clientId y la lleva al contrato.
 *
 * Una entrada de la puerta: escribe su fila del espejo, así la mesa la ve en su foto antes del sync. Anotar dos
 * veces lo mismo deja una sola fila. La puerta no pregunta nada más: entrar dos veces no da nada.
 *
 * Un canje de una mesa, que pregunta antes de mostrar "Canjeado": lo admite de una sola vez (repo.admitRedemption,
 * una sola sentencia, con la fila del beneficio tomada en Postgres), solo si ese pase no tiene otro canje no doble de
 * ese beneficio y si los canjes no dobles están por debajo del tope. Contesta noted (ok), already con la hora del que
 * ya estaba, o sold_out. Repetir el mismo clientId vuelve a dar ok, sin otra fila.
 */
export async function noteScanItem(repo: Repo, event: EventRecord, station: ScanStation, item: ScanItem): Promise<NoteResult> {
  const result = (status: NoteStatus, error: string | null = null): NoteResult => ({ clientId: item.clientId, status, error });
  if (!belongsToStation(station, item)) return result("rejected", "fuera del puesto");
  if (item.action !== "checkin" && item.action !== "redeem") return result("rejected", ONLY_CHECKINS);
  if (!isScannedAtInRange(item.scannedAt, event)) return result("rejected", "hora de la lectura fuera de rango");
  try {
    const read = await verifiedRead(repo, event, station, item);
    if (!read) return result("rejected", UNVERIFIED_READ);
    const view = await repo.getPassView(item.passId);
    if (!view || view.event.id !== event.id || view.pass.status === "pending") return result("rejected", UNKNOWN_PASS);
    if (item.action === "redeem") return await admitRedeem(repo, event, item, view, read);
    if (!view.pass.account) return result("rejected", UNKNOWN_PASS);
    if (!view.contractId) return result("rejected", "evento sin contrato");
    await recordCheckInRow(repo, event, item, view, read);
    return result("noted");
  } catch (error) {
    if (error instanceof RevokedPass) return result("rejected", UNKNOWN_PASS);
    if (error instanceof ClientIdTaken) return result("rejected", "clientId de otro registro");
    if (error instanceof InvalidScannedAt) return result("rejected", "hora de la lectura fuera de rango");
    return result("retry", describe(error));
  }
}

/** La admisión del canje que pregunta una mesa: las comprobaciones de syncRedeem (o del premio de la ruta) y una sola sentencia. */
async function admitRedeem(repo: Repo, event: EventRecord, item: ScanItem, view: PassView, read: VerifiedRead): Promise<NoteResult> {
  const result = (status: NoteStatus, error: string | null = null): NoteResult => ({ clientId: item.clientId, status, error });
  const benefitId = item.benefitId as string;
  // El premio de la ruta vive en la base: no pide cuenta, contrato ni lugar en el contrato, pero sí haberlo ganado.
  const routePrize = await isRoutePrize(event.id, benefitId);
  if (!routePrize && !view.pass.account) return result("rejected", UNKNOWN_PASS);
  if (!routePrize && !view.contractId) return result("rejected", "evento sin contrato");
  const benefit = view.benefits.find((b) => b.id === benefitId);
  if (!benefit) return result("rejected", routePrize ? "la credencial todavía no ganó este premio" : "la entrada no incluye ese beneficio");
  if (!routePrize && benefit.chainIndex === null) return result("rejected", "beneficio sin lugar en el contrato");
  const admission = await repo.admitRedemption({
    clientId: item.clientId,
    eventId: event.id,
    passId: view.pass.id,
    benefitId,
    scannerId: read.scannerId,
    scannedAt: item.scannedAt,
    via: read.via,
  });
  if (admission.status === "revoked") return { ...result("rejected", UNKNOWN_PASS), revoked: true };
  if (admission.status === "accepted") return result("noted");
  if (admission.status === "duplicate") return { ...result("already"), at: admission.at };
  if (admission.status === "exhausted") return result("sold_out");
  return result("rejected", UNKNOWN_PASS);
}

// ---------- Los pedidos de /api/scan ----------

const MAX_ITEMS_PER_SYNC = 20;

type SyncStation = ScanStation & { permitsQueued?: (item: ScanItem, view: PassView) => boolean };

const snapshotKey = (token: string) => createHash("sha256").update(token).digest("hex");

/** Solo una foto autorizada de open o sync amplía el conjunto. Cada ficha tiene su propia
 * lista, aunque el mismo celular vuelva a abrir la mesa. Solo se guardan ids de pase y beneficio. */
export async function rememberMesaSnapshot(access: StationAccess, snapshot: ScanSnapshot, token: string, expiresAt: number): Promise<void> {
  if (!access.storesMesaSnapshots || snapshot.station.kind !== "mesa") return;
  const grants = new Map<string, string[]>();
  for (const pass of snapshot.passes) {
    for (const id of pass.benefits) {
      if (!grants.has(id)) grants.set(id, []);
      grants.get(id)!.push(pass.id);
    }
  }
  const db = getDb();
  await db.run("DELETE FROM mesa_snapshots WHERE expires_at <= ?", [Date.now()]);
  await db.run(`INSERT INTO mesa_snapshots (session_hash, event_id, expires_at, grants_by_benefit)
    VALUES (?, ?, ?, ?) ON CONFLICT (session_hash) DO UPDATE SET grants_by_benefit = excluded.grants_by_benefit`,
    [snapshotKey(token), access.event.id, expiresAt, JSON.stringify([...grants])]);
}

/** Una sesión de mesa desactualizada solo puede subir pases y canjes que ya conocía.
 * La hora del cliente no acredita ni la existencia del pase ni el beneficio. */
export async function stationForSync(auth: Extract<ScanAuth, { ok: true }>): Promise<SyncStation> {
  const station = stationOf(auth.access);
  if (!auth.tableChanged) return station;
  const db = getDb();
  const row = auth.access.storesMesaSnapshots && await db.one(
    "SELECT grants_by_benefit FROM mesa_snapshots WHERE session_hash = ? AND event_id = ?",
    [snapshotKey(String(auth.body.token)), auth.access.event.id],
  );
  if (row) {
    const pairs: [string, string[]][] = JSON.parse(String(row.grants_by_benefit));
    const grants = new Map(pairs.map(([id, passes]) => [id, new Set(passes)]));
    return { ...station, permitsQueued: (item) => !!item.benefitId && !!grants.get(item.benefitId)?.has(item.passId) };
  }
  // Fichas anteriores a 050: solo hay evidencia hasta la emisión firmada. La activación
  // y la entrega del beneficio deben ser anteriores según el servidor, nunca scannedAt.
  const issued = (auth.session?.expiresAt ?? 0) - SCAN_SESSION_TTL_MS;
  return {
    ...station,
    permitsQueued: (item, { pass, benefits }) => {
      const grant = benefits.find((b) => b.id === item.benefitId);
      return !!grant && !!pass.activatedAt && [pass.createdAt, pass.activatedAt, grant.grantedAt].every((at) => Date.parse(at) < issued);
    },
  };
}

export type ScanAuth =
  | {
      ok: true;
      access: StationAccess;
      tableChanged?: true;
      body: Record<string, unknown>;
      /** La sesión con que vino el pedido, o null si vino con el código. */
      session: ScanSessionClaims | null;
      /**
       * Una huella del código del puesto (el que lleva la ficha, o el que vino), para contar por puesto (el freno de la
       * búsqueda de la puerta). Contar por ficha dejaba renovar el cupo pidiendo una ficha nueva, que open da sin contar nada.
       */
      principal: string;
    }
  | { ok: false; response: Response };

const badRequest = (): ScanAuth => ({ ok: false, response: Response.json({ error: "bad_request" }, { status: 400 }) });
const regrouping = (): ScanAuth => ({ ok: false, response: Response.json({ error: "table_regrouping" }, { status: 409 }) });
const unauthorized = (error: string): ScanAuth => ({ ok: false, response: Response.json({ error }, { status: 401 }) });

/**
 * Lee el cuerpo del pedido y resuelve a qué evento y a qué puesto abre. Con la ficha de sesión que dio open
 * (`token`, src/server/sesion-escaner.ts) no pasa por ningún freno: la ficha la firmó el servidor y va atada
 * al código, así que si el código se cambió la ficha deja de valer. Con el código (`code`, lo que manda open,
 * y la cola de una versión anterior) los equivocados se cuentan por la IP que pone la plataforma (no la que
 * dice x-forwarded-for) y en total, con una espera que crece: ver scannerStationCodeAttempts en limites.ts.
 */
export async function authorizeScanRequest(repo: Repo, request: Request, mode?: "sync"): Promise<ScanAuth> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return badRequest();
  }
  // Un cuerpo que es JSON pero no es un objeto ("null", una lista) tampoco sirve.
  if (!body || typeof body !== "object" || Array.isArray(body)) return badRequest();

  const token = typeof body.token === "string" ? body.token : "";
  if (token) {
    const session = await readScanSession(token);
    if (!session) {
      // Una ficha legítima vale menos que los códigos: si además el evento ya terminó, se dice eso y no "volvé a
      // abrir", que no se puede. Así el celular suelta la lista en vez de guardarla para siempre.
      const vieja = await readScanSession(token, 0);
      const puesto = vieja ? await lookupScanStation(vieja.code, repo) : null;
      if (!vieja || puesto?.event.id !== vieja.eventId) return unauthorized("session_expired");
      if (stationCodesExpired(puesto.event)) return unauthorized("expired");
      // Con la ficha vencida el celular vuelve a abrir solo, con el código que tiene. A uno que sacaron se le dice eso, y no vuelve.
      return unauthorized((await isScannerRevoked(vieja.eventId, vieja.code, vieja.scannerId)) ? "session_revoked" : "session_expired");
    }
    const access = await lookupScanStation(session.code, repo, mode === "sync" ? body.mesaIds : undefined);
    // El código se cambió desde el panel: la sesión que lo llevaba se cierra con él.
    if (!access || access.event.id !== session.eventId) return unauthorized("wrong_code");
    if (stationCodesExpired(access.event)) return unauthorized("expired");
    // Un celular que sacó quien organiza (panel.ts revoca su ficha por id, sesion-escaner.ts) contesta session_revoked:
    // distinto de una ficha vencida y de un código cambiado, así el celular sabe que le sacaron sin cambiar el código
    // a los demás. Con cada trabajo con la ficha queda anotada la última vista; la de un sacado no se toca.
    if (session.scannerId && !(await markScannerSeen(session.eventId, session.code, session.scannerId))) return unauthorized("session_revoked");
    if (access.kind === "regrouping") {
      // Solo la cola de una sesión ya abierta, nunca el código solo ni otra foto.
      if (mode !== "sync" || !session.scannerId || !access.original) return regrouping();
      return { ok: true, access: access.original, tableChanged: true, body, session, principal: sessionFingerprint(session.code) };
    }
    return { ok: true, access, body, session, principal: sessionFingerprint(session.code) };
  }

  const attempts = scannerStationCodeAttempts();
  const key = clientKey(request.headers);
  const wait = await attempts.blockedFor(key);
  if (wait > 0) {
    return {
      ok: false,
      response: Response.json({ error: "too_many_attempts" }, { status: 429, headers: { "Retry-After": String(Math.ceil(wait / 1000)) } }),
    };
  }
  const code = typeof body.code === "string" ? body.code : "";
  if (!code) return badRequest();
  const access = await lookupScanStation(code, repo);
  if (!access) {
    await noteStationGateFailure(key, "scanner");
    return unauthorized("wrong_code");
  }
  // Los códigos vencen un día después del evento: el código es bueno, así que no cuenta como intento, pero no abre.
  if (stationCodesExpired(access.event)) return unauthorized("expired");
  if (access.kind === "regrouping") return regrouping();
  return { ok: true, access, body, session: null, principal: sessionFingerprint(normalizeStationCode(code)) };
}

/** La ficha de sesión para la foto que se devuelve al abrir un puesto: el escáner la manda en vez del código desde ahí. */
export async function openScanSession(auth: Extract<ScanAuth, { ok: true }>): Promise<{ token: string; expiresAt: string }> {
  const eventId = auth.access.event.id;
  // Con la ficha, el celular es el de la ficha, diga lo que diga el cuerpo: si no, uno pide otra con otro id y sacarlo
  // del puesto no le hace nada.
  if (auth.session?.scannerId) return issueScanSession({ eventId, code: auth.session.code, scannerId: auth.session.scannerId });
  // Con el código queda anotado (y se le borra una baja anterior: quien tiene el código vuelve a entrar). Con eso el
  // panel lista quiénes están en cada puesto y los puede sacar de a uno; al que no dice su id se le pone uno.
  const code = auth.session?.code ?? normalizeStationCode(String(auth.body.code ?? ""));
  const scannerId = (typeof auth.body.scannerId === "string" ? clean(auth.body.scannerId).slice(0, 64) : "") || randomUUID().slice(0, 8);
  await reopenScanner(eventId, code, scannerId);
  return issueScanSession({ eventId, code, scannerId });
}

/**
 * En la puerta de un evento de dos firmas: anota la llave que manda el celular, para que quien organiza lo autorice.
 * Devuelve si, después de contestar, hay que contar lo que se pueda. `headers`, los del pedido, para el freno por conexión.
 */
export async function noteScanner({ access, body, session }: Extract<ScanAuth, { ok: true }>, headers: Headers, items: readonly ScanItem[] = []): Promise<boolean> {
  if (access.kind !== "gate") return false;
  const scannerId = session?.scannerId ?? (typeof body.scannerId === "string" ? clean(body.scannerId).slice(0, 64) : "");
  await registerScanner(access.event.id, body.scannerKey, scannerId, clientKey(headers));
  return body.scannerKey !== undefined || items.some((item) => item.proof);
}

const ACTIONS = new Set(["checkin", "redeem", "visit", "presence"]);

// La forma de la fecha de cada lectura vive en src/lib/fecha-iso.ts, porque la capa de datos la vuelve a mirar.
export { isRealIsoDate };

/** Sin NUL ni otros controles: Postgres no los guarda, y en un id o un nombre de escáner no significan nada. */
const clean = (text: string): string => text.replace(/[\u0000-\u001f\u007f]/g, "");

/** El QR del celular tiene 274 letras y el impreso 112: nada más largo es un QR, salvo el que firma el celular, que llega a 342. */
const QR_MAX_LENGTH = 320;
const SIGNED_QR_MAX_LENGTH = 360;
/** Una llave tiene 43 letras y una firma 86. */
const PROOF_MAX_LENGTH = 100;

/** Los ids que el contraste con la cadena usa para lo que trae del contrato ("chain:<pase>:..."): un escáner no los puede ocupar. */
const RESERVED_CLIENT_ID = /^chain:/i;

/** La firma del celular que leyó. Sin la forma esperada se ignora: esa persona entra igual, y no cuenta para el auspicio. */
function parseProof(raw: unknown): { proof?: ScanProof } {
  const { key, signature } = (raw ?? {}) as Record<string, unknown>;
  const short = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= PROOF_MAX_LENGTH;
  return short(key) && short(signature) ? { proof: { key, signature } } : {};
}

/** Los registros del pedido, con su forma comprobada. Devuelve null si alguno no tiene la forma esperada. */
export function parseScanItems(raw: unknown): ScanItem[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ITEMS_PER_SYNC) return null;
  const items: ScanItem[] = [];
  for (const value of raw) {
    if (!value || typeof value !== "object") return null;
    const v = value as Record<string, unknown>;
    const clientId = typeof v.clientId === "string" ? clean(v.clientId) : "";
    const action = typeof v.action === "string" ? v.action : "";
    const passId = typeof v.passId === "string" ? v.passId.toUpperCase() : "";
    const benefitId = typeof v.benefitId === "string" ? clean(v.benefitId) : null;
    const scannedAt = typeof v.scannedAt === "string" ? v.scannedAt : "";
    const scannerId = typeof v.scannerId === "string" ? clean(v.scannerId).slice(0, 64) : "";
    const qr = typeof v.qr === "string" ? clean(v.qr).trim().toUpperCase() : "";
    if (!clientId || clientId.length > 64 || RESERVED_CLIENT_ID.test(clientId) || !ACTIONS.has(action) || !isValidPassId(passId) || !isRealIsoDate(scannedAt)) return null;
    if (benefitId !== null && benefitId.length > 64) return null;
    if (qr.length > QR_MAX_LENGTH && (qr.length > SIGNED_QR_MAX_LENGTH || parseQrPayload(qr)?.via !== "signed")) return null;
    // "manual" es lo único que el cliente puede decir de cómo leyó; lo demás lo decide el servidor con el QR.
    const via = v.via === "manual" ? { via: "manual" as const } : {};
    items.push({ clientId, action: action as ScanItem["action"], passId, benefitId, scannedAt, scannerId, ...(qr ? { qr } : {}), ...via, ...parseProof(v.proof) });
  }
  return items;
}
