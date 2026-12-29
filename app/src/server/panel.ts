// In English: the organizer's panel and the sponsor report, on the server. Access keys, station codes, the numbers, and the
// comparison with the contracts.
//
// El panel de quien organiza y el informe para quien auspicia, del lado del servidor: la clave con la
// que se entra al panel de cada evento, los códigos de puesto que reciben los voluntarios, los números
// que salen del espejo en la base y el contraste con la cadena (status, attendees e info del contrato).
// No importa nada de Next, así los scripts también lo pueden usar; lo que depende del pedido HTTP
// (la cookie, las respuestas) está en panel-sesion.ts. Las tablas propias están en migrations/003-panel.sql.
import { archivedReceipt, type ArchivedReceipt } from "./evidencia.ts";
import { eventEditForm } from "./editar-evento.ts";
import { teamCode } from "./evento/equipo.ts";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { translate, type Lang } from "../i18n/index.ts";
import { isPublicKind, type CredentialKind } from "../lib/credential-kinds.ts";
import type { ScanVia } from "../lib/escaner-api.ts";
import { localLogoOrNull } from "../lib/logo.ts";
import { base32Encode, bytesToBase64url } from "../lib/qr-codec.ts";
import { STATION_CODE_LENGTH, isValidStationCode, normalizeStationCode } from "../lib/station-code.ts";
import { isRafflePrize } from "./evento/incluye.ts";
import { getDb, jsonParam, readJson, type Db } from "./base/index.ts";
import { shortAccount } from "./coorganizar.ts";
import { BUSY, tryExclusive } from "./compartido.ts";
import { explorerUrl, reportNetwork } from "./explorador.ts";
import { describeForLog } from "./log.ts";
import { getEventPublicKey } from "./qr-keys.ts";
import {
  ClientIdTaken,
  getRepo,
  type Benefit,
  type BenefitKind,
  type EventActionKind,
  type EventActionVia,
  type EventRecord,
  type GrantSource,
  type Pass,
  type PassStatus,
  type Repo,
  type TicketType,
} from "./repo.ts";
import { readContractCapacity, smallestCapacity } from "./evento/cupo.ts";
import { settleInterrupted } from "./evento/emitir.ts";
import { isListOnly, listOnlyByEnv } from "./evento/por-lista.ts";
import { pollarRejected } from "./kit/publicar.ts";
import { getEventGate, listGatePasses } from "./presencia/tablas.ts";
import { getGate, isPermanentContractError, rumboPass, type PassStatusOnChain } from "./stellar.ts";
import { forgetScanners, scannerSessionsByEvent } from "./sesion-escaner.ts";
import { availableGifts, type Gift } from "./vales.ts";

// ---------- La base ----------
// Las tablas del panel (003-panel.sql) viven en la base de siempre (src/server/base), con el resto.

const now = () => new Date().toISOString();

/** Un registro del espejo que la cola del escáner todavía va a llevar al contrato: ni llegó, ni fue doble, ni lo rechazó el contrato para siempre. */
const isPendingSync = (row: { synced: boolean; duplicate: boolean; error: string | null }): boolean => !row.synced && !row.duplicate && !isPermanentContractError(row.error);

// ---------- La clave de organizador ----------

/** Quince bytes al azar: veinticuatro letras y números en base32. */
const ORGANIZER_KEY_BYTES = 15;

/**
 * Cómo queda la clave en la base. En producción va cifrada (base/cifrado.ts), así una copia de la base no abre los
 * paneles, y en base64 porque la columna es de texto. En SQLite de desarrollo queda tal cual.
 */
const SEALED_KEY = "cifrada:";
const keyContext = (eventId: string) => `organizer_keys.key:${eventId}`;
const sealKey = (eventId: string, key: string): string => {
  const { secrets } = getDb();
  return secrets.encrypted ? SEALED_KEY + Buffer.from(secrets.sealBytes(Buffer.from(key, "utf8"), keyContext(eventId))).toString("base64") : key;
};
const openKey = (eventId: string, stored: string): string =>
  stored.startsWith(SEALED_KEY) ? Buffer.from(getDb().secrets.openBytes(new Uint8Array(Buffer.from(stored.slice(SEALED_KEY.length), "base64")), keyContext(eventId))).toString("utf8") : stored;

/** La clave con la que se entra al panel del evento. La crea la primera vez que hace falta. */
export async function getOrCreateOrganizerKey(eventId: string): Promise<string> {
  const db = getDb();
  const select = async () => (await db.one("SELECT key FROM organizer_keys WHERE event_id = ?", [eventId]))?.key as string | undefined;
  const found = await select();
  if (found) {
    // Una clave de antes de que se cifraran: se cifra ahora, la primera vez que se usa.
    if (db.secrets.encrypted && !found.startsWith(SEALED_KEY)) await db.run("UPDATE organizer_keys SET key = ? WHERE event_id = ? AND key = ?", [sealKey(eventId, found), eventId, found]);
    return openKey(eventId, found);
  }
  // Si dos pedidos llegan a la vez, gana el primero y el otro lee la clave que quedó.
  const key = base32Encode(new Uint8Array(randomBytes(ORGANIZER_KEY_BYTES)));
  await db.run("INSERT INTO organizer_keys (event_id, key, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", [eventId, sealKey(eventId, key), now()]);
  return openKey(eventId, (await select()) as string);
}

/**
 * Una clave nueva para el panel del evento: la de antes deja de abrirlo en el acto (los enlaces para compartir el
 * panel que ya se pasaron, y las cookies que dejaron). La sesión de quienes entran con su cuenta no depende de ella.
 */
export async function rotateOrganizerKey(eventId: string): Promise<string> {
  await getDb().run("DELETE FROM organizer_keys WHERE event_id = ?", [eventId]);
  return getOrCreateOrganizerKey(eventId);
}

/** Si la clave abre el panel de ese evento. Se compara sin que el tiempo delate en qué letra difiere. */
export async function verifyOrganizerKey(eventId: string, key: string | null | undefined): Promise<boolean> {
  if (!key) return false;
  const expected = Buffer.from(await getOrCreateOrganizerKey(eventId), "utf8");
  const given = Buffer.from(key.trim().toUpperCase(), "utf8");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// ---------- Lo que se hizo en cada evento ----------

/** Cuántas acciones muestra el panel. */
const PANEL_ACTIONS = 30;

/** Quién hizo algo en el panel: con la cuenta de organizador, o con la clave (organizer null). Es la forma de PanelAccess. */
export interface PanelActor {
  via: EventActionVia;
  organizer: { id: string } | null;
}

/**
 * Anota lo que se acaba de hacer en el panel (event_actions, 024-registro-evento.sql). Se llama después de que la acción salió bien.
 * Si anotarlo falla, la acción ya está hecha: queda dicho en el registro del servidor y no se contesta con un error.
 */
export async function recordPanelAction(event: EventRecord, actor: PanelActor, action: EventActionKind, repo: Repo = getRepo()): Promise<void> {
  const organizerId = actor.via === "organizer" ? (actor.organizer?.id ?? null) : null;
  try {
    await repo.recordEventAction({ eventId: event.id, action, via: organizerId ? "organizer" : "key", organizerId });
  } catch (error) {
    console.error(`[panel] No se pudo anotar ${action} del evento ${event.id}: ${describeForLog(error)}`);
  }
}

// ---------- Los códigos de puesto ----------
// Un código por puesto: la puerta y una mesa por beneficio. Quien organiza los ve en el panel y se
// los pasa a cada voluntario; el escáner abre el puesto con el suyo (src/server/escaner.ts usa
// resolveStationCode) y recibe la clave pública del evento para verificar las credenciales sin red.

export type StationKind = "gate" | "benefit" | "stand" | "mesa";

export interface StationCode {
  /** Doce letras y números, sin guiones. La interfaz lo muestra como "ABCD-EFGH-JKLM" (src/lib/station-code.ts). */
  code: string;
  eventId: string;
  kind: StationKind;
  /** El beneficio que se canjea en el puesto, o null si es la puerta, un stand o una mesa entera. */
  benefitId: string | null;
  /** El stand de quien auspicia, si el puesto es un stand (src/server/stands.ts). */
  standId: string | null;
  /** La mesa que comparten los canjes, si el código abre una mesa entera (un código para los que tienen la misma mesa). */
  mesa: string | null;
  createdAt: string;
}

/** Un celular de voluntario que se anotó en un puesto con su ficha de sesión (sesion-escaner.ts). */
export interface PanelScanner {
  /** El id que se da el celular (lo escribe el escáner al abrir el puesto) o el que trae la ficha. */
  scannerId: string;
  /** La primera y la última vez que este celular habló con el servidor con la ficha de ese puesto. */
  firstSeenAt: string;
  lastSeenAt: string;
  /** Cuándo lo sacó quien organiza del puesto, o null si sigue dentro. */
  revokedAt: string | null;
}

/**
 * Un código de puesto con cómo se llama y dónde está, para mostrarlo.
 */
export interface PanelStation extends StationCode {
  /** El nombre del beneficio; null para la puerta (la interfaz pone "Puerta") y para un stand. En una mesa entera, los nombres de los canjes que abre. */
  benefitName: string | null;
  /** El nombre de quien auspicia, si el puesto es un stand. */
  standName: string | null;
  /** Dónde se canjea: la mesa que el beneficio dijo, o la mesa entera si el código abre sus canjes juntos. */
  station: string | null;
  /** Los celulares que están (o estuvieron) en el puesto: el panel puede sacar a uno sin cambiar el código a los demás. */
  scanners: PanelScanner[];
}

/** El stand que abre un código de puesto de tipo "stand". */
export interface StationStand {
  id: string;
  name: string;
  logoUrl: string | null;
}

/** Lo que recibe el escáner cuando un voluntario abre su puesto con el código. */
export interface StationAccess {
  event: EventRecord;
  kind: StationKind;
  benefit: Benefit | null;
  /** El stand, si el código es de un stand; si no, null. */
  stand: StationStand | null;
  /** Los canjes que abre el código de una mesa entera (los que tienen la misma mesa); vacío en los demás códigos. */
  mesaBenefits: Benefit[];
  mesaKey: string | null;
  /** La migración 050 permite guardar la foto autorizada por ficha. */
  storesMesaSnapshots?: boolean;
  /** El catálogo entero del evento, para que el escáner sepa qué puede ver en una credencial. */
  benefits: Benefit[];
  /** La clave pública del evento en base64url: con ella el escáner verifica los QR sin red (la privada no sale del servidor). */
  publicKey: string;
}

// El nombre agrupa, pero no identifica: renombrar o reordenar no cambia los permisos.
// Si cambian los integrantes, el código anterior no autoriza el grupo nuevo.
function mesaHash(ids: readonly string[]): string {
  return createHash("sha256").update(JSON.stringify([...ids].sort())).digest("base64url");
}

function sharedTables(benefits: Benefit[]): Map<string, string> {
  const groups = new Map<string, string[]>();
  for (const b of benefits) {
    if (!b.station) continue;
    const ids = groups.get(b.station) ?? [];
    ids.push(b.id);
    groups.set(b.station, ids);
  }
  const tables = new Map<string, string>();
  for (const [name, ids] of groups) {
    if (ids.length < 2) continue;
    const key = mesaHash(ids);
    tables.set(key, name);
  }
  return tables;
}

const rowToStation = (row: Record<string, unknown>, tables: Map<string, string>): StationCode => ({
  code: String(row.code),
  eventId: String(row.event_id),
  kind: row.mesa_key != null ? "mesa" : String(row.kind) as StationKind,
  benefitId: row.benefit_id === null || row.benefit_id === undefined ? null : String(row.benefit_id),
  standId: row.stand_id === null || row.stand_id === undefined ? null : String(row.stand_id),
  mesa: tables.get(String(row.mesa_key)) ?? null,
  createdAt: String(row.created_at),
});

/** Ocho bytes al azar dan trece letras en base32: se usan las primeras doce, sesenta bits. */
async function newStationCode(db: Db): Promise<string> {
  for (;;) {
    const code = base32Encode(new Uint8Array(randomBytes(8))).slice(0, STATION_CODE_LENGTH);
    if (!(await db.one("SELECT 1 AS yes FROM station_codes WHERE code = ?", [code]))) return code;
  }
}

export async function listStationCodes(eventId: string, tables?: Map<string, string>): Promise<StationCode[]> {
  const rows = await getDb().all("SELECT * FROM station_codes WHERE event_id = ? ORDER BY CASE kind WHEN 'gate' THEN 0 WHEN 'benefit' THEN 1 ELSE 2 END, created_at", [eventId]);
  const names = tables ?? sharedTables(await getRepo().listBenefits(eventId));
  return rows.map((row) => rowToStation(row, names)).filter((c) => c.kind !== "mesa" || c.mesa !== null);
}

/** Los códigos de puesto del evento: uno para la puerta, uno por canje, uno por stand y uno por mesa compartida. Crea los que falten. */
export async function ensureStationCodes(event: EventRecord, repo: Repo = getRepo()): Promise<StationCode[]> {
  const db = getDb();
  const benefits = await repo.listBenefits(event.id);
  const tables = sharedTables(benefits);
  const existing = await listStationCodes(event.id, tables);
  // ON CONFLICT: si dos pedidos abren el panel a la vez, el segundo no choca con el código que ya creó el primero.
  const insert = async (kind: Exclude<StationKind, "mesa">, benefitId: string | null, standId: string | null) =>
    db.run("INSERT INTO station_codes (code, event_id, kind, benefit_id, stand_id, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", [
      await newStationCode(db),
      event.id,
      kind,
      benefitId,
      standId,
      now(),
    ]);
  if (!existing.some((c) => c.kind === "gate")) await insert("gate", null, null);
  for (const benefit of benefits) {
    if (!existing.some((c) => c.kind === "benefit" && c.benefitId === benefit.id)) await insert("benefit", benefit.id, null);
  }
  // Los stands (src/server/stands.ts) viven en su propia tabla: acá solo se lee el id.
  const stands = await db.all("SELECT id FROM stands WHERE event_id = ? ORDER BY sort_order, created_at", [event.id]);
  for (const stand of stands) {
    if (!existing.some((c) => c.kind === "stand" && c.standId === stand.id)) await insert("stand", null, String(stand.id));
  }
  // Una mesa que comparten dos o más canjes abre con un solo código, y el escáner elige qué se entrega. Los
  // códigos por canje quedan: los que ya repartieron las fichas con el de antes siguen valiendo.
  if (!tables.size) return listStationCodes(event.id, tables);
  // Un despliegue puede adelantarse a las migraciones. No probar con un INSERT fallido:
  // en Postgres abortaría la transacción, y tampoco hay que ocultar otros errores de escritura.
  const columns = await db.all(db.dialect === "sqlite" ? "PRAGMA table_info(station_codes)" :
    "SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'station_codes'");
  if (columns.some((c) => c.name === "mesa_key")) {
    const withIds = columns.some((c) => c.name === "mesa_ids");
    for (const [key, name] of tables) {
      const ids = benefits.filter((b) => b.station === name).map((b) => b.id).sort();
      const old = existing.find((c) => c.kind === "mesa" && c.mesa === name);
      if (old) {
        if (withIds) await rememberMembers(db, old.code, ids);
        continue;
      }
      const params = [await newStationCode(db), event.id, now(), key];
      if (withIds) await db.run("INSERT INTO station_codes (code, event_id, kind, created_at, mesa_key, mesa_ids) VALUES (?, ?, 'benefit', ?, ?, ?) ON CONFLICT DO NOTHING", [...params, JSON.stringify(ids)]);
      else await db.run("INSERT INTO station_codes (code, event_id, kind, created_at, mesa_key) VALUES (?, ?, 'benefit', ?, ?) ON CONFLICT DO NOTHING", params);
    }
  }
  return listStationCodes(event.id, tables);
}

/**
 * Un código de puesto nuevo en lugar del dado (si se filtró, o cambió quien atiende): el viejo deja de abrir el
 * escáner en el acto (y con él, la sesión de cualquier celular que lo tuviera abierto), y el puesto queda con uno
 * nuevo. Solo un código de este evento. Devuelve el código nuevo, o null si el dado no era de este evento.
 */
export async function regenerateStationCode(event: EventRecord, input: string, repo: Repo = getRepo()): Promise<StationCode | null> {
  const code = normalizeStationCode(input);
  if (!isValidStationCode(code)) return null;
  const db = getDb();
  const row = await db.one("SELECT * FROM station_codes WHERE code = ? AND event_id = ?", [code, event.id]);
  if (!row) return null;
  const old = rowToStation(row, sharedTables(await repo.listBenefits(event.id)));
  if (old.kind === "mesa" && !old.mesa) return null;
  // Una sola escritura: si falla el reemplazo sigue el anterior. Si otro pedido ya lo cambió, no pisamos el nuevo.
  const fresh = await newStationCode(db);
  const createdAt = now();
  const changed = await db.run("UPDATE station_codes SET code = ?, created_at = ? WHERE code = ? AND event_id = ?", [fresh, createdAt, code, event.id]);
  if (!changed) return null;
  await forgetScanners(event.id, code);
  return { ...old, code: fresh, createdAt };
}

/** Para el escáner: a qué evento y puesto corresponde lo que escribió el voluntario, o null. */
export async function resolveStationCode(input: string, repo: Repo = getRepo()): Promise<StationAccess | null> {
  const station = await lookupScanStation(input, repo);
  return station?.kind === "regrouping" ? null : station;
}

// Completa códigos de 048 solo mientras el grupo coincide con la huella original.
async function rememberMembers(db: Db, code: string, ids: string[]) {
  await db.run("UPDATE station_codes SET mesa_ids = ? WHERE code = ? AND mesa_key = ? AND mesa_ids IS NULL", [JSON.stringify(ids.sort()), code, mesaHash(ids)]);
}

// Los canjes se editan de a uno. Mientras no coincida el grupo exacto, la mesa no da
// acceso, pero su código sigue existiendo: no hay que descartar lo que quedó en cola.
export async function lookupScanStation(input: string, repo: Repo, queuedIds?: unknown): Promise<StationAccess | { kind: "regrouping"; event: EventRecord; original: StationAccess | null } | null> {
  const code = normalizeStationCode(input);
  if (!isValidStationCode(code)) return null;
  const db = getDb();
  const row = await db.one("SELECT * FROM station_codes WHERE code = ?", [code]);
  if (!row) return null;
  const event = await repo.getEventById(String(row.event_id));
  if (!event) return null;
  const benefits = await repo.listBenefits(event.id);
  const station = rowToStation(row, sharedTables(benefits));
  if (station.kind === "mesa" && !station.mesa) {
    // Para una cola de antes de 050 vale la lista de la foto SOLO si da la huella guardada
    // al crear el código. Nunca se amplía por el nombre ni se confía en los ids del cliente.
    const ids: unknown = row.mesa_ids ? JSON.parse(String(row.mesa_ids)) : queuedIds;
    const valid = Array.isArray(ids) && ids.every((id) => typeof id === "string") && mesaHash(ids) === row.mesa_key;
    const members = valid ? benefits.filter((b) => ids.includes(b.id)) : [];
    const original: StationAccess | null = members.length ? {
      event, kind: "mesa", storesMesaSnapshots: row.mesa_ids !== undefined, benefit: null, stand: null, mesaBenefits: members, mesaKey: String(row.mesa_key), benefits: members, publicKey: "",
    } : null;
    return { kind: "regrouping", event, original };
  }
  if (!["gate", "benefit", "stand", "mesa"].includes(station.kind)) return null;
  const benefit = station.benefitId ? (benefits.find((b) => b.id === station.benefitId) ?? null) : null;
  // Un código de mesa sin su beneficio (o de la mesa de un beneficio de otro evento) no abre nada: nunca cae a la puerta.
  if (station.kind === "benefit" && !benefit) return null;
  let stand: StationStand | null = null;
  if (station.kind === "stand") {
    const standRow = await db.one("SELECT id, name, logo_url FROM stands WHERE id = ?", [station.standId]);
    if (!standRow) return null;
    stand = { id: String(standRow.id), name: String(standRow.name), logoUrl: localLogoOrNull(standRow.logo_url) };
  }
  // Una mesa entera abre sus canjes juntos: si ya no queda ninguno con esa mesa, el código se cierra.
  const mesaBenefits = station.kind === "mesa" ? benefits.filter((b) => b.station === station.mesa) : [];
  if (station.kind === "mesa" && mesaBenefits.length === 0) return null;
  if (station.kind === "mesa" && row.mesa_ids === null) await rememberMembers(db, code, mesaBenefits.map((b) => b.id));
  return { event, kind: station.kind, benefit, stand, mesaBenefits, ...(station.kind === "mesa" ? { storesMesaSnapshots: row.mesa_ids !== undefined } : {}), mesaKey: station.kind === "mesa" ? String(row.mesa_key) : null, benefits, publicKey: bytesToBase64url(await getEventPublicKey(event.id)) };
}

// ---------- El estado del panel ----------

export interface PanelEvent {
  id: string;
  slug: string;
  name: string;
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  place: string;
  venue: string | null;
  organizerName: string;
  capacity: number | null;
}

export interface PanelPassBenefit {
  benefitId: string;
  name: string;
  kind: BenefitKind;
  source: GrantSource;
  redeemed: boolean;
  /** Si algún escáner intentó canjearlo de nuevo. */
  duplicate: boolean;
}

export interface PanelPass {
  id: string;
  name: string;
  ticketTypeId: string;
  ticketTypeName: string;
  /** Quién es en el evento: asistente, jurado, mentoría... */
  kind: CredentialKind;
  /** El equipo, si el evento se inscribe por equipos. */
  team: string | null;
  status: PassStatus;
  revokedAt?: string | null;
  /** Si el pase tiene cuenta en la cadena (y por eso se puede contrastar). */
  onChain: boolean;
  createdAt: string;
  checkedInAt: string | null;
  /** Si aceptó que la comunidad le escriba (la casilla opcional de la inscripción). */
  contactConsent: boolean;
  benefits: PanelPassBenefit[];
}

export interface PanelDuplicate {
  id: string;
  kind: "checkin" | "redemption";
  passId: string;
  name: string;
  benefitName: string | null;
  scannedAt: string;
  scannerId: string | null;
  /** El puesto donde se registró (la mesa del beneficio); null si no se sabe. La puerta la pone la pantalla. */
  station: string | null;
  /** Cómo se leyó la credencial (el QR del celular, el impreso, a mano); null si el registro es de antes o vino de la cadena. */
  via: ScanVia | null;
}

export interface Tally {
  granted: number;
  redeemed: number;
}

export interface PanelCounters {
  /** Credenciales emitidas: pases activos o que ya entraron. */
  issued: number;
  /** Lugares tomados según eventFull: entradas públicas emitidas (incluso bajas) o en envío. */
  occupied: number;
  /** Pases que todavía no se activaron: la suma de los dos de abajo. */
  pending: number;
  /** De esos, los de entradas pagas: el pago no terminó. */
  pendingPayment: number;
  /** De esos, los de entradas gratis: nadie debe nada, falta prepararles la cuenta y anotarlos (una importación a medio mandar). */
  pendingSetup: number;
  capacity: number | null;
  checkedIn: number;
  lunch: Tally;
  prizes: Tally;
}

export interface PanelBenefitRow {
  id: string;
  name: string;
  kind: BenefitKind;
  station: string | null;
  granted: number;
  redeemed: number;
  duplicates: number;
  /** Cuántos hay en total (150 poleras), o null si no hay tope. */
  stock: number | null;
  /** Cuántos quedan, nunca menos que cero: de un premio, los que nadie ganó todavía; de lo demás, los que no se retiraron. Null si no hay tope. */
  remaining: number | null;
  /** Por cuántos se pasó el tope (dos mesas sin red que entregaron de más). Cero si no hay tope o no se pasó. */
  exceeded: number;
}

export interface PanelTicketTypeRow {
  id: string;
  name: string;
  priceUsdc: number;
  issued: number;
  pending: number;
}

export interface PanelState {
  edit: ReturnType<typeof eventEditForm>;
  generatedAt: string;
  event: PanelEvent;
  counters: PanelCounters;
  /** Entradas y canjes que un escáner registró y todavía no llegaron al contrato. */
  pendingSync: number;
  syncDelayed: boolean;
  ticketTypes: PanelTicketTypeRow[];
  benefits: PanelBenefitRow[];
  /** Lo que ahora mismo se puede dar a mano con un vale, y a qué tipos de credencial. Vacío si no hay nada. */
  gifts: Gift[];
  passes: PanelPass[];
  duplicates: PanelDuplicate[];
  /** Los códigos de puesto para los voluntarios: la puerta y una mesa por beneficio. */
  stations: PanelStation[];
  lastChainSync: ChainSyncSummary | null;
  /** Un recibo guardado de este evento, si la red de prueba se reinició: ya no hay contra qué verificar. */
  archivedReceipt: ArchivedReceipt | null;
  /** Estado efectivo, a diferencia de edit.listOnly (la casilla guardada). */
  listOnly: boolean;
  listOnlyByEnv: boolean;
  /** Los canjes que cuentan como dinámicas: los que sumó quien organiza, los que no vienen de la plantilla. */
  dynamics: PanelDynamic[];
  /** Los equipos de la hackatón, de más dinámicas canjeadas a menos. */
  teams: PanelTeamRow[];
  /** El sorteo, si el evento tiene premio del sorteo: si la lista está congelada y quién ganó (src/server/sorteo.ts). */
  raffle: PanelRaffle | null;
  /** Lo que se hizo en el panel (un código nuevo, una importación, un stand, la clave), lo último primero. */
  actions: PanelAction[];
  /**
   * Los tipos de credencial cuyo contrato Pollar no aceptó (kit/publicar.ts): quien se inscribe con Google ahí ve
   * "Tu cuenta no autorizó la inscripción". El panel los lista con "Reintentar" (POST /api/admin/<evento>/pollar).
   */
  pollarRejected: PanelPollarRejected[];
}

export interface PanelAction {
  id: string;
  action: EventActionKind;
  via: EventActionVia;
  /** La cuenta de organizador abreviada; null si se hizo con la clave (o la cuenta ya no está). */
  by: string | null;
  at: string;
}

export interface PanelPollarRejected {
  id: string;
  name: string;
}

export interface PanelRaffle {
  prize: { id: string; name: string; stock: number | null };
  /** Si la pantalla en vivo ya congeló la lista: sin eso no se anota a nadie. */
  frozen: boolean;
  winners: PanelRaffleWinner[];
}

export interface PanelRaffleWinner {
  passId: string;
  name: string;
  proofUrl: string;
  at: string;
  /** Si ya retiró el premio en la mesa. */
  redeemed: boolean;
}

export interface PanelDynamic {
  id: string;
  name: string;
}

export interface PanelTeamRow {
  id: string;
  name: string;
  /** El código con que se suma alguien desde su credencial. */
  code: string;
  members: Array<{ passId: string; name: string }>;
  /** Cuántas veces canjeó el equipo cada dinámica, por id de canje. Sin dobles. */
  byDynamic: Record<string, number>;
  /** El total de dinámicas canjeadas por el equipo. */
  dynamicsWon: number;
  /** Los premios que ganó el equipo (los nombres), dados desde el panel. */
  prizes: string[];
}

function toPanelEvent(event: EventRecord): PanelEvent {
  const { id, slug, name, startsAt, endsAt, timezone, place, venue, organizerName, capacity } = event;
  return { id, slug, name, startsAt, endsAt, timezone, place, venue, organizerName, capacity };
}

interface Collected {
  state: PanelState;
  /** El correo de cada pase, solo para el CSV. Nunca va al JSON del panel ni al informe. */
  emails: Map<string, string>;
}

async function collect(event: EventRecord, repo: Repo): Promise<Collected> {
  // Todo por lote: el panel se pide cada cinco segundos, y con trescientas credenciales no puede costar seiscientas consultas.
  const [ticketTypes, benefits, withPerson, granted, checkIns, redemptions, passTeams] = await Promise.all([
    repo.listTicketTypes(event.id),
    repo.listBenefits(event.id),
    repo.listPassesWithPerson(event.id),
    repo.listPassBenefitsByEvent(event.id),
    repo.listCheckIns(event.id),
    repo.listRedemptions(event.id),
    repo.listPassTeams(event.id),
  ]);
  const teamOf = new Map(passTeams.map((p) => [p.passId, p.team.name] as const));
  const passes = withPerson.map((w) => w.pass);
  const persons = new Map(withPerson.map((w) => [w.pass.id, w.person] as const));
  const benefitById = new Map(benefits.map((b) => [b.id, b]));
  const ticketTypeById = new Map(ticketTypes.map((t) => [t.id, t]));

  // Un canje está hecho si alguna fila del espejo no es doble; es doble si alguna lo es.
  const redeemed = new Set<string>();
  const duplicated = new Set<string>();
  for (const r of redemptions) (r.duplicate ? duplicated : redeemed).add(`${r.passId}:${r.benefitId}`);

  const emails = new Map<string, string>();
  const panelPasses: PanelPass[] = passes.map((pass) => {
    const person = persons.get(pass.id);
    if (person) emails.set(pass.id, person.email);
    return {
      id: pass.id,
      name: person?.name ?? "",
      ticketTypeId: pass.ticketTypeId,
      ticketTypeName: ticketTypeById.get(pass.ticketTypeId)?.name ?? "",
      kind: ticketTypeById.get(pass.ticketTypeId)?.credentialKind ?? "attendee",
      team: teamOf.get(pass.id) ?? null,
      status: pass.status,
      revokedAt: pass.revokedAt,
      onChain: Boolean(pass.account),
      createdAt: pass.createdAt,
      checkedInAt: pass.checkedInAt,
      contactConsent: pass.contactConsent,
      benefits: (granted.get(pass.id) ?? []).map((b) => ({
        benefitId: b.id,
        name: b.name,
        kind: b.kind,
        source: b.source,
        redeemed: redeemed.has(`${pass.id}:${b.id}`),
        duplicate: duplicated.has(`${pass.id}:${b.id}`),
      })),
    };
  });
  panelPasses.sort((a, b) => a.name.localeCompare(b.name, "es") || a.createdAt.localeCompare(b.createdAt));

  // La baja impide usos futuros, pero no borra la asistencia ni los canjes de quien entró.
  const counts = (p: PanelPass) => !p.revokedAt || p.status === "checked_in";
  const countedPasses = panelPasses.filter(counts);
  const issuedPasses = countedPasses.filter((p) => p.status !== "pending");
  const benefitRows: PanelBenefitRow[] = benefits.map((b) => {
    // Una baja no devuelve a la mesa lo que ya se entregó: el stock conserva todas las entregas.
    const deliveries = panelPasses.filter((p) => p.benefits.some((pb) => pb.benefitId === b.id && pb.redeemed));
    // Un premio que ya tiene alguien no se le puede dar a nadie más, aunque no lo haya retirado (evento/premios.ts). El del sorteo tampoco
    // vuelve con una baja: esa credencial ya salió.
    const taken = b.kind === "prize" ? panelPasses.filter((p) => p.benefits.some((pb) => pb.benefitId === b.id && (!p.revokedAt || pb.redeemed || isRafflePrize(b)))) : deliveries;
    return {
      id: b.id,
      name: b.name,
      kind: b.kind,
      station: b.station,
      granted: issuedPasses.filter((p) => p.benefits.some((pb) => pb.benefitId === b.id)).length,
      redeemed: deliveries.filter(counts).length,
      duplicates: redemptions.filter((r) => r.duplicate && r.benefitId === b.id).length,
      stock: b.stock,
      remaining: b.stock === null ? null : Math.max(0, b.stock - taken.length),
      exceeded: b.stock === null ? 0 : Math.max(0, deliveries.length - b.stock),
    };
  });
  const tally = (kind: BenefitKind): Tally =>
    benefitRows
      .filter((b) => b.kind === kind)
      .reduce((acc, b) => ({ granted: acc.granted + b.granted, redeemed: acc.redeemed + b.redeemed }), { granted: 0, redeemed: 0 });

  const ticketTypeRows: PanelTicketTypeRow[] = ticketTypes.map((t) => ({
    id: t.id,
    name: t.name,
    priceUsdc: t.priceUsdc,
    issued: issuedPasses.filter((p) => p.ticketTypeId === t.id).length,
    pending: countedPasses.filter((p) => p.ticketTypeId === t.id && p.status === "pending").length,
  }));

  const nameOf = (passId: string) => persons.get(passId)?.name ?? passId;
  const duplicates: PanelDuplicate[] = [
    ...checkIns
      .filter((c) => c.duplicate)
      .map((c) => ({ id: c.id, kind: "checkin" as const, passId: c.passId, name: nameOf(c.passId), benefitName: null, scannedAt: c.scannedAt, scannerId: c.scannerId, station: null, via: c.via })),
    ...redemptions
      .filter((r) => r.duplicate)
      .map((r) => ({
        id: r.id,
        kind: "redemption" as const,
        passId: r.passId,
        name: nameOf(r.passId),
        benefitName: benefitById.get(r.benefitId)?.name ?? null,
        scannedAt: r.scannedAt,
        scannerId: r.scannerId,
        station: benefitById.get(r.benefitId)?.station ?? null,
        via: r.via,
      })),
  ].sort((a, b) => b.scannedAt.localeCompare(a.scannedAt));

  const standNames = new Map((await getDb().all("SELECT id, name FROM stands WHERE event_id = ?", [event.id])).map((s) => [String(s.id), String(s.name)]));
  // Los celulares de cada puesto, del más reciente al más viejo, con los que le sacaron al final. Una sola lectura
  // para todo el evento: el panel se pide cada cinco segundos.
  const scannersPorCodigo = new Map<string, PanelScanner[]>();
  for (const s of await scannerSessionsByEvent(event.id)) {
    const list = scannersPorCodigo.get(s.code);
    const row: PanelScanner = { scannerId: s.scannerId, firstSeenAt: s.firstSeenAt, lastSeenAt: s.lastSeenAt, revokedAt: s.revokedAt };
    if (list) list.push(row);
    else scannersPorCodigo.set(s.code, [row]);
  }
  const stations: PanelStation[] = (await listStationCodes(event.id, sharedTables(benefits))).map((c) => {
    const benefit = c.benefitId ? benefitById.get(c.benefitId) : undefined;
    // En una mesa entera, el panel le pone los nombres de los canjes que abre al código (y la mesa como dónde).
    const nombresDeMesa = c.kind === "mesa" ? benefits.filter((b) => b.station === c.mesa).map((b) => b.name).join(", ") : null;
    return { ...c, scanners: scannersPorCodigo.get(c.code) ?? [], benefitName: c.kind === "mesa" ? nombresDeMesa : (benefit?.name ?? null), standName: c.standId ? (standNames.get(c.standId) ?? null) : null, station: c.kind === "mesa" ? (c.mesa ?? null) : (benefit?.station ?? null) };
  });

  // "de 200 lugares": el cupo de la base, o el del contrato si es menor (se recuerda un minuto, no se lee en cada pedido).
  const archived = await archivedReceipt(event.id);
  const capacity = archived ? event.capacity : smallestCapacity(event.capacity, ...(await Promise.all(ticketTypes.map((t) => readContractCapacity(t.contractId ?? event.contractId)))));

  // Las dinámicas son los canjes que sumó quien organiza (no vienen de la plantilla y no son el premio del sorteo).
  const dynamics: PanelDynamic[] = benefits.filter((b) => b.templateKey === null && b.kind !== "prize").map((b) => ({ id: b.id, name: b.name }));
  const passById = new Map(panelPasses.map((p) => [p.id, p] as const));
  const teamsById = new Map<string, PanelTeamRow>();
  for (const { passId, team } of passTeams) {
    const row = teamsById.get(team.id) ?? { id: team.id, name: team.name, code: teamCode(team.id), members: [], byDynamic: {}, dynamicsWon: 0, prizes: [] };
    teamsById.set(team.id, row);
    const pass = passById.get(passId);
    row.members.push({ passId, name: pass?.name ?? "" });
    for (const pb of pass?.benefits ?? []) if (pb.kind === "prize" && !row.prizes.includes(pb.name)) row.prizes.push(pb.name);
    for (const d of dynamics) {
      if (pass?.benefits.some((pb) => pb.benefitId === d.id && pb.redeemed)) {
        row.byDynamic[d.id] = (row.byDynamic[d.id] ?? 0) + 1;
        row.dynamicsWon++;
      }
    }
  }
  const teams = [...teamsById.values()].sort((a, b) => b.dynamicsWon - a.dynamicsWon || a.name.localeCompare(b.name, "es"));
  for (const team of teams) team.members.sort((a, b) => a.name.localeCompare(b.name, "es"));

  // El sorteo: las tablas de la lista congelada (014) y de quién ganó (025) se leen acá, sin importar vivo.ts ni sorteo.ts.
  const rafflePrize = benefits.find(isRafflePrize);
  let raffle: PanelRaffle | null = null;
  if (rafflePrize) {
    const db = getDb();
    const frozen = (await db.one("SELECT 1 AS yes FROM raffle_lists WHERE event_id = ? LIMIT 1", [event.id])) !== null;
    const rows = await db.all("SELECT pass_id, proof_url, created_at FROM raffle_winners WHERE benefit_id = ? ORDER BY created_at", [rafflePrize.id]);
    const winners = rows.map((w) => {
      const pass = passById.get(String(w.pass_id));
      return {
        passId: String(w.pass_id),
        name: pass?.name ?? String(w.pass_id),
        proofUrl: String(w.proof_url),
        at: String(w.created_at),
        redeemed: pass?.benefits.some((b) => b.benefitId === rafflePrize.id && b.redeemed) ?? false,
      };
    });
    raffle = { prize: { id: rafflePrize.id, name: rafflePrize.name, stock: rafflePrize.stock }, frozen, winners };
  }

  const pending = [...checkIns.filter(isPendingSync), ...redemptions.filter(isPendingSync)];
  const state: PanelState = {
    generatedAt: now(),
    event: toPanelEvent(event),
    edit: eventEditForm(event),
    counters: {
      issued: issuedPasses.length,
      occupied: passes.filter((p) => {
        const ticket = ticketTypeById.get(p.ticketTypeId);
        return ticket && isPublicKind(ticket.credentialKind) && (p.status !== "pending" || p.issuing);
      }).length,
      pending: countedPasses.length - issuedPasses.length,
      pendingPayment: ticketTypeRows.filter((t) => t.priceUsdc > 0).reduce((n, t) => n + t.pending, 0),
      pendingSetup: ticketTypeRows.filter((t) => t.priceUsdc <= 0).reduce((n, t) => n + t.pending, 0),
      capacity,
      checkedIn: issuedPasses.filter((p) => p.status === "checked_in").length,
      lunch: tally("lunch"),
      prizes: tally("prize"),
    },
    // Lo que la cola del escáner todavía va a mandar. Lo que el contrato rechazó para siempre no está pendiente.
    pendingSync: pending.length,
    syncDelayed: pending.some((row) => Boolean(row.error)),
    ticketTypes: ticketTypeRows,
    benefits: benefitRows,
    gifts: await availableGifts(event, benefits),
    passes: panelPasses,
    duplicates,
    stations,
    archivedReceipt: archived,
    lastChainSync: archived ? null : await getLastChainSync(event.id),
    listOnly: isListOnly(event),
    listOnlyByEnv: listOnlyByEnv(event),
    dynamics,
    teams,
    raffle,
    actions: (await repo.listEventActions(event.id, PANEL_ACTIONS)).map((a) => ({
      id: a.id,
      action: a.action,
      via: a.via,
      by: a.via === "organizer" && a.organizerPublicKey ? shortAccount(a.organizerPublicKey) : null,
      at: a.createdAt,
    })),
    pollarRejected: pollarRejected(ticketTypes).map((t) => ({ id: t.id, name: t.name })),
  };
  return { state, emails };
}

/** Todo lo que el panel muestra, leído del espejo en la base. */
export async function getPanelState(event: EventRecord, repo: Repo = getRepo()): Promise<PanelState> {
  return (await collect(event, repo)).state;
}

// ---------- El informe para quien auspicia ----------

/** Números, nunca personas. */
export interface SponsorReport {
  generatedAt: string;
  event: PanelEvent;
  issued: number;
  occupied: number;
  /** El cupo que se muestra: el de la base, o el del contrato si es menor. Null si no hay cupo fijado. */
  capacity: number | null;
  checkedIn: number;
  ticketTypes: PanelTicketTypeRow[];
  benefits: PanelBenefitRow[];
  /** El beneficio que abre el informe (headlineBenefit). */
  headline: PanelBenefitRow | null;
  /** Intentos de canjear o entrar de nuevo que se rechazaron. */
  duplicatesRejected: number;
}

/** El almuerzo, si alguien lo tiene; si no, lo que más gente tiene. Un informe no abre con "0 de 0" si hay otra cosa que contar. */
export function headlineBenefit<B extends Pick<PanelBenefitRow, "kind" | "granted">>(benefits: readonly B[]): B | null {
  const given = benefits.filter((b) => b.granted > 0).sort((a, b) => b.granted - a.granted);
  return given.find((b) => b.kind === "lunch") ?? given[0] ?? benefits[0] ?? null;
}

export async function getSponsorReport(event: EventRecord, repo: Repo = getRepo()): Promise<SponsorReport> {
  const state = await getPanelState(event, repo);
  return {
    generatedAt: state.generatedAt,
    event: state.event,
    issued: state.counters.issued,
    occupied: state.counters.occupied,
    capacity: state.counters.capacity,
    checkedIn: state.counters.checkedIn,
    ticketTypes: state.ticketTypes,
    benefits: state.benefits,
    headline: headlineBenefit(state.benefits),
    duplicatesRejected: state.duplicates.length,
  };
}

// ---------- El CSV ----------

/** Cómo empieza una celda que una hoja de cálculo toma como fórmula: =, +, -, @, una tabulación o un retorno. */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Una celda del CSV. El nombre y el correo los escribe quien se inscribe, y un "=HYPERLINK(...)" o un
 * "=cmd|..." se ejecutaría como fórmula al abrir el CSV en Excel o en Sheets, en la computadora de quien
 * organiza. Al texto que empieza así se le antepone una comilla simple, que la hoja muestra como texto;
 * después se entrecomilla si lleva comas, comillas, punto y coma o saltos de línea.
 */
export function csvCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** La lista de pases para quien organiza: pase, nombre, correo, entrada, estado y canjes. Con marca de orden para que Excel lo abra en UTF-8. */
export async function buildPassesCsv(event: EventRecord, lang: Lang, repo: Repo = getRepo()): Promise<string> {
  const { state, emails } = await collect(event, repo);
  const t = (key: string) => translate(lang, key);
  const statusLabel: Record<PassStatus, string> = {
    pending: t("panel.pase.pendiente"),
    active: t("panel.pase.activo"),
    checked_in: t("panel.pase.entro"),
  };
  const benefitLabel = (b: PanelPassBenefit) =>
    `${b.name}: ${b.redeemed ? t("panel.csv.canjeado") : b.source === "raffle" ? t("panel.csv.ganado") : t("panel.csv.pendiente")}`;
  const header = ["pase", "nombre", "correo", "entrada", "estado", "canjes"].map((k) => t(`panel.csv.${k}`));
  const rows = state.passes.map((p) => [p.id, p.name, emails.get(p.id) ?? "", p.ticketTypeName, statusLabel[p.status], p.benefits.map(benefitLabel).join("; ")]);
  return `﻿${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/** La hora de una lectura en la zona del evento, como la lee una hoja de cálculo: 2026-12-05 12:31:04. */
function localTime(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")}`;
}

/**
 * Los canjes, uno por fila y en el orden en que se leyeron: canje, credencial, nombre, correo, hora en la zona
 * del evento, mesa del beneficio, cómo se leyó y transacción. Los dobles no entran. Con marca de orden para Excel.
 */
export async function buildRedemptionsCsv(event: EventRecord, lang: Lang, repo: Repo = getRepo()): Promise<string> {
  const [benefits, withPerson, redemptions] = await Promise.all([repo.listBenefits(event.id), repo.listPassesWithPerson(event.id), repo.listRedemptions(event.id)]);
  const benefitById = new Map(benefits.map((b) => [b.id, b]));
  const personOf = new Map(withPerson.map((w) => [w.pass.id, w.person] as const));
  const t = (key: string) => translate(lang, key);
  const header = ["canje", "pase", "nombre", "correo", "hora", "mesa", "via", "transaccion"].map((k) => t(`panel.csv.${k}`));
  const rows = redemptions
    .filter((r) => !r.duplicate)
    .sort((a, b) => a.scannedAt.localeCompare(b.scannedAt))
    .map((r) => {
      const benefit = benefitById.get(r.benefitId);
      const person = personOf.get(r.passId);
      return [
        benefit?.name ?? "",
        r.passId,
        person?.name ?? "",
        person?.email ?? "",
        localTime(r.scannedAt, event.timezone),
        benefit?.station ?? "",
        r.via ? t(`panel.csv.via.${r.via}`) : "",
        r.txHash ?? "",
      ];
    });
  return `﻿${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/**
 * Quienes aceptaron que la comunidad que organiza les escriba (la casilla opcional de la inscripción),
 * con su correo. Solo las credenciales emitidas: una inscripción que no terminó no cuenta. Lo usa el
 * paquete para el programa de embajadores; nunca va al JSON del panel ni al informe.
 */
export async function listChapterContacts(event: EventRecord, repo: Repo = getRepo()): Promise<Array<{ passId: string; name: string; email: string }>> {
  const { state, emails } = await collect(event, repo);
  return state.passes
    .filter((p) => p.status !== "pending" && p.contactConsent && emails.has(p.id))
    .map((p) => ({ passId: p.id, name: p.name, email: emails.get(p.id) as string }));
}

/** El CSV de esos contactos: nombre y correo, sin fórmulas, con marca de orden para Excel. */
export async function buildChapterContactsCsv(event: EventRecord, lang: Lang, repo: Repo = getRepo()): Promise<string> {
  const t = (key: string) => translate(lang, key);
  const header = [t("panel.csv.nombre"), t("panel.csv.correo")];
  const rows = (await listChapterContacts(event, repo)).map((c) => [c.name, c.email]);
  return `﻿${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

// ---------- El contraste con la cadena ----------

/** Quién figura como escáner en lo que el contraste trae de la cadena. */
export const CHAIN_SCANNER_ID = "cadena";
const CHAIN_CONCURRENCY = 4;

export type ChainMismatchReason = "no_pass_on_chain" | "checked_in_only_in_mirror" | "redeemed_only_in_mirror" | "unknown_benefit";

export interface ChainMismatch {
  passId: string;
  reason: ChainMismatchReason;
  detail: string | null;
}

/** Con qué número se canjea un beneficio en su contrato: el que se ve en cada redeem del explorador. */
export interface ContractBenefit {
  index: number;
  name: string;
}

/**
 * Los números de los beneficios en el contrato de esas entradas (las que comparten uno), en orden. Con ellos
 * cualquiera cuenta los canjes en el explorador, sin pasar por Rumbo. En Solana no hay llamadas a redeem que contar.
 */
export async function contractBenefits(ticketTypes: TicketType[], repo: Repo = getRepo()): Promise<ContractBenefit[]> {
  if (reportNetwork() === "solana") return [];
  const names = new Map<number, string>();
  for (const benefit of (await Promise.all(ticketTypes.map((t) => repo.listTicketTypeBenefits(t.id)))).flat()) names.set(benefit.chainIndex, benefit.name);
  return [...names].map(([index, name]) => ({ index, name })).sort((a, b) => a.index - b.index);
}

export interface ChainContractSummary {
  contractId: string;
  /** Los tipos de entrada que viven en ese contrato. */
  label: string;
  issued: number;
  checkedIn: number;
  attendees: number;
  /** Cuántos de los que entraron según la cadena son pases de este espejo. */
  knownAttendees: number;
  error: string | null;
  /** Dónde lo ve cualquiera, sin pasar por Rumbo. Falta en las verificaciones guardadas antes de que existiera. */
  url?: string;
  /** Qué se entrega con cada número de redeem. Falta en las verificaciones guardadas antes de que existiera. */
  benefits?: ContractBenefit[];
}

export interface ChainSyncSummary {
  syncedAt: string;
  durationMs: number;
  contracts: ChainContractSummary[];
  /** Pases con cuenta que se consultaron uno por uno (status). */
  passesChecked: number;
  /** Entradas y canjes que estaban en la cadena y faltaban en el espejo: se agregaron. */
  checkInsAdded: number;
  redemptionsAdded: number;
  /** Pases a los que se les corrigió el estado o el número de pase. */
  passesFixed: number;
  /** Registros del espejo que todavía no llegaron a la cadena (la cola del escáner los va a mandar). */
  pendingSync: number;
  /** Cuentas que entraron según la cadena y no son de ningún pase del espejo. */
  unknownOnChain: number;
  mismatches: ChainMismatch[];
  errors: string[];
}

/**
 * Lo que el resumen dice de una consulta que falló. El detalle (direcciones del RPC, texto del SDK) va al
 * registro del servidor y no al panel, que solo necesita saber que no se pudo.
 */
export const CHAIN_UNAVAILABLE = "unavailable";

function logChainError(what: string, error: unknown): void {
  console.error(`[panel] No se pudo consultar la cadena (${what}): ${describeForLog(error)}`);
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++] as T;
      await fn(item);
    }
  });
  await Promise.all(workers);
}

async function saveChainSync(eventId: string, summary: ChainSyncSummary): Promise<void> {
  const db = getDb();
  await db.run(`INSERT INTO chain_syncs (id, event_id, synced_at, summary) VALUES (?, ?, ?, ${jsonParam(db)})`, [randomUUID(), eventId, summary.syncedAt, JSON.stringify(summary)]);
}

export async function getLastChainSync(eventId: string): Promise<ChainSyncSummary | null> {
  const row = await getDb().one("SELECT summary FROM chain_syncs WHERE event_id = ? ORDER BY synced_at DESC LIMIT 1", [eventId]);
  return row ? readJson<ChainSyncSummary>(row.summary) : null;
}

/**
 * refreshFromChain con el turno del evento: una sola verificación de cada evento a la vez, aunque la pidan dos
 * personas que coorganizan, dos pestañas o dos instancias del servidor. Cada una lee la cadena credencial por
 * credencial durante minutos, y varias juntas le compiten al escáner por el nodo y por la base. Con el turno
 * tomado devuelve BUSY sin leer nada: la que está corriendo termina y deja su resultado en el panel.
 */
export function refreshFromChainInTurn(event: EventRecord, repo: Repo = getRepo()): Promise<ChainSyncSummary | typeof BUSY> {
  return tryExclusive(`chain:${event.id}`, () => refreshFromChain(event, repo));
}

export function eventContracts(event: EventRecord, ticketTypes: TicketType[]): string[] {
  return [...new Set([...ticketTypes.map((t) => t.contractId), event.contractId].filter((c): c is string => Boolean(c)))];
}

/** Solo los contratos sumados a la puerta de dos firmas la usan; los demás los firma el servidor. */
export async function gateVerifier(eventId: string) {
  const gate = (await getEventGate(eventId))?.contractId;
  const passes = new Set(gate ? await listGatePasses(eventId) : []);
  return (contractId: string, actual: string) => actual === (passes.has(contractId) ? gate : getGate().publicKey());
}

/**
 * Lee la cadena y la compara con el espejo. La cadena es la que garantiza "una sola vez", así que lo
 * que ella dice que pasó y acá falta se agrega (entradas, canjes, el número de pase); lo que acá figura
 * y en la cadena no, o está por sincronizar (lo manda la cola del escáner) o es una diferencia para revisar.
 */
export async function refreshFromChain(event: EventRecord, repo: Repo = getRepo()): Promise<ChainSyncSummary> {
  const started = Date.now();
  // Antes de leer los pases: el que dejó pendiente un corte no tiene cuenta, y más abajo no se lo podría buscar en la red.
  const recovered = await settleInterrupted(repo, event.id);
  const [ticketTypes, passes] = await Promise.all([repo.listTicketTypes(event.id), repo.listPasses(event.id)]);
  const contractOf = (pass: Pass): string | null => ticketTypes.find((t) => t.id === pass.ticketTypeId)?.contractId ?? event.contractId;
  const contractIds = eventContracts(event, ticketTypes);
  const accounts = new Set(passes.map((p) => p.account).filter(Boolean));
  const summary: ChainSyncSummary = {
    syncedAt: "",
    durationMs: 0,
    contracts: [],
    passesChecked: 0,
    checkInsAdded: 0,
    redemptionsAdded: 0,
    passesFixed: recovered,
    pendingSync: 0,
    unknownOnChain: 0,
    mismatches: [],
    errors: [],
  };

  const network = reportNetwork();
  let matchesGate: Awaited<ReturnType<typeof gateVerifier>> | null = null;
  if (network !== "solana") {
    try {
      matchesGate = await gateVerifier(event.id);
    } catch (error) {
      // Sin esos datos no sabemos qué puerta corresponde, pero sí podemos leer las cifras.
      logChainError("puerta del evento", error);
      summary.errors.push(`gate: ${CHAIN_UNAVAILABLE}`);
    }
  }
  for (const contractId of contractIds) {
    const own = ticketTypes.filter((t) => (t.contractId ?? event.contractId) === contractId);
    const label = own.map((t) => t.name).join(", ") || event.name;
    const url = explorerUrl(network, "contract", contractId);
    try {
      const [info, attendees] = await Promise.all([rumboPass.info(contractId), rumboPass.attendees(contractId)]);
      const known = attendees.filter((a) => accounts.has(a)).length;
      const benefits = await contractBenefits(own, repo);
      let error = null;
      if (matchesGate && info.gate && !matchesGate(contractId, info.gate)) {
        error = "gate_mismatch";
        summary.errors.push(`${label}: ${error}`);
      }
      summary.contracts.push({ contractId, label, issued: info.issued, checkedIn: info.checked_in, attendees: attendees.length, knownAttendees: known, error, url, benefits });
      summary.unknownOnChain += attendees.length - known;
    } catch (error) {
      logChainError(`contrato ${contractId}`, error);
      summary.contracts.push({ contractId, label, issued: 0, checkedIn: 0, attendees: 0, knownAttendees: 0, error: CHAIN_UNAVAILABLE, url });
      summary.errors.push(`${label}: ${CHAIN_UNAVAILABLE}`);
    }
  }

  const withAccount = passes.filter((p) => p.account && contractOf(p));
  await mapLimit(withAccount, CHAIN_CONCURRENCY, async (pass) => {
    let status: PassStatusOnChain;
    try {
      status = await rumboPass.status(contractOf(pass) as string, pass.account as string);
    } catch (error) {
      logChainError(`pase ${pass.id}`, error);
      summary.errors.push(`${pass.id}: ${CHAIN_UNAVAILABLE}`);
      return;
    }
    summary.passesChecked++;
    await reconcilePass(pass, status, repo, summary);
  });

  summary.syncedAt = now();
  summary.durationMs = Date.now() - started;
  await saveChainSync(event.id, summary);
  return summary;
}

async function reconcilePass(pass: Pass, status: PassStatusOnChain, repo: Repo, summary: ChainSyncSummary): Promise<void> {
  if (!status.has_pass) {
    if (pass.status !== "pending") summary.mismatches.push({ passId: pass.id, reason: "no_pass_on_chain", detail: null });
    return;
  }

  // El pase existe en la cadena: el espejo tiene que decir al menos "activo" y tener su número.
  const patch: { status?: PassStatus; chainNumber?: number } = {};
  if (pass.status === "pending") patch.status = "active";
  if (status.number > 0 && pass.chainNumber !== status.number) patch.chainNumber = status.number;
  if (status.checked_in && pass.status !== "checked_in") patch.status = "checked_in";
  if (Object.keys(patch).length > 0) {
    await repo.updatePass(pass.id, patch);
    summary.passesFixed++;
  }

  const [checkIns, redemptions, ticketBenefits] = await Promise.all([
    repo.listCheckInsForPass(pass.id),
    repo.listRedemptionsForPass(pass.id),
    repo.listTicketTypeBenefits(pass.ticketTypeId),
  ]);

  if (status.checked_in) {
    const real = checkIns.filter((c) => !c.duplicate);
    if (real.length === 0) {
      try {
        const added = await repo.recordCheckIn({ clientId: `chain:${pass.id}:checkin`, eventId: pass.eventId, passId: pass.id, scannerId: CHAIN_SCANNER_ID }, "chain");
        await repo.markCheckIn(added.id, { synced: true });
        summary.checkInsAdded++;
      } catch (error) {
        // El id reservado ya es de otro registro (una base de antes de que el escáner los rechazara): se anota y se sigue con el resto.
        if (!(error instanceof ClientIdTaken)) throw error;
        summary.errors.push(`${pass.id}: ${CHAIN_UNAVAILABLE}`);
      }
    } else {
      for (const c of real.filter((c) => !c.synced)) await repo.markCheckIn(c.id, { synced: true });
    }
  } else if (pass.status === "checked_in") {
    if (checkIns.some(isPendingSync)) summary.pendingSync++;
    else summary.mismatches.push({ passId: pass.id, reason: "checked_in_only_in_mirror", detail: null });
  }

  const realRedemptions = redemptions.filter((r) => !r.duplicate);
  for (const index of status.redeemed) {
    const benefit = ticketBenefits.find((b) => b.chainIndex === index);
    if (!benefit) {
      summary.mismatches.push({ passId: pass.id, reason: "unknown_benefit", detail: String(index) });
      continue;
    }
    const mine = realRedemptions.filter((r) => r.benefitId === benefit.id);
    if (mine.length === 0) {
      await repo.grantBenefit(pass.id, benefit.id, "ticket");
      try {
        const added = await repo.recordRedemption({
          clientId: `chain:${pass.id}:${benefit.id}`,
          eventId: pass.eventId,
          passId: pass.id,
          benefitId: benefit.id,
          scannerId: CHAIN_SCANNER_ID,
        }, "chain");
        await repo.markRedemption(added.id, { synced: true });
        summary.redemptionsAdded++;
      } catch (error) {
        if (!(error instanceof ClientIdTaken)) throw error;
        summary.errors.push(`${pass.id}: ${CHAIN_UNAVAILABLE}`);
      }
    } else {
      for (const r of mine.filter((r) => !r.synced)) await repo.markRedemption(r.id, { synced: true });
    }
  }
  for (const r of realRedemptions) {
    const benefit = ticketBenefits.find((b) => b.id === r.benefitId);
    if (!benefit || status.redeemed.includes(benefit.chainIndex)) continue;
    if (isPendingSync(r)) summary.pendingSync++;
    else summary.mismatches.push({ passId: pass.id, reason: "redeemed_only_in_mirror", detail: benefit.name });
  }
}
