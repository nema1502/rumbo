// In English: the tables of the two-signature gate and the sponsor's pool. An event without a row in event_gates has no
// gate, and everything works as it always did.
//
// Lo que se guarda de la puerta de dos firmas y del pozo de quien auspicia (032-puerta-y-pozo.sql). Lo que decide si
// un evento tiene puerta es su fila en event_gates, y si un contrato pasa por ella, la suya en gate_passes. Sin esas
// filas, sin las tablas o en Solana, todas las lecturas de acá contestan "no hay" y la app sigue como siempre.
import { getDb, jsonParam, marks, readJson, type Row } from "../base/index.ts";
import { getEnv } from "../env.ts";
import { newScannerKeys, newScannerKeysFrom } from "../limites.ts";
import { solanaEnabled } from "../solana/index.ts";
import type { SignedReading } from "../../lib/presencia-lectura.ts";

/** Si al publicar se ofrece la puerta (RUMBO_PRESENCE=1). Un evento que ya la tiene anda igual con la variable apagada. */
export function presenceOffered(): boolean {
  return !solanaEnabled() && getEnv("RUMBO_PRESENCE") === "1";
}

const now = (): string => new Date().toISOString();
const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const number = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

let ready = false;

/** Postgres se migra aparte del despliegue: hasta que corra la 032 no hay puertas. Se recuerda que está, nunca que falta. */
async function tablesReady(): Promise<boolean> {
  if (solanaEnabled()) return false;
  if (ready) return true;
  const db = getDb();
  ready = db.dialect !== "postgres" || Boolean((await db.one("SELECT to_regclass('presences') IS NOT NULL AS ready"))?.ready);
  return ready;
}

// ---------- El contrato de pozos de este servidor ----------

/** De qué depende que un contrato de pozos sirva: si algo de esto cambia, hace falta otro. */
export interface PoolContractTerms {
  /** La cuenta de la puerta de este servidor. */
  operator: string;
  asset: string;
  poolWasm: string;
  gateWasm: string;
}

export async function findPoolContract(t: PoolContractTerms): Promise<string | null> {
  const row = await getDb().one("SELECT contract_id FROM pool_contracts WHERE operator = ? AND asset = ? AND pool_wasm = ? AND gate_wasm = ?", [t.operator, t.asset, t.poolWasm, t.gateWasm]);
  return text(row?.contract_id);
}

export async function savePoolContract(t: PoolContractTerms, contractId: string): Promise<void> {
  await getDb().run("INSERT INTO pool_contracts (operator, asset, pool_wasm, gate_wasm, contract_id, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", [
    t.operator,
    t.asset,
    t.poolWasm,
    t.gateWasm,
    contractId,
    now(),
  ]);
}

/** Si ese contrato de pozos lo creó este servidor, ahora o con un código anterior. */
export async function isOwnPoolContract(contractId: string): Promise<boolean> {
  return (await tablesReady()) && (await getDb().one("SELECT 1 AS yes FROM pool_contracts WHERE contract_id = ?", [contractId])) !== null;
}

// ---------- La puerta de cada evento ----------

export interface EventGate {
  eventId: string;
  /** El contrato de la puerta, o null si se eligió y todavía no se publicó. */
  contractId: string | null;
  /** El contrato de pozos que la creó: solo en ese se puede abrir su pozo. */
  poolContract: string | null;
  /** Cuándo deja de contar. */
  closesAt: string | null;
  /** El evento de muestra: cualquier celular que abra la puerta cuenta sin que lo autoricen. */
  autoAuthorize: boolean;
}

export async function getEventGate(eventId: string): Promise<EventGate | null> {
  if (!(await tablesReady())) return null;
  const row = await getDb().one("SELECT * FROM event_gates WHERE event_id = ?", [eventId]);
  if (!row) return null;
  return { eventId, contractId: text(row.contract_id), poolContract: text(row.pool_contract), closesAt: text(row.closes_at), autoAuthorize: Boolean(row.auto_authorize) };
}

/** De estos eventos, cuáles eligieron la puerta. */
export async function eventsWithGate(eventIds: readonly string[]): Promise<Set<string>> {
  if (eventIds.length === 0 || !(await tablesReady())) return new Set();
  return new Set((await getDb().all(`SELECT event_id FROM event_gates WHERE event_id IN (${marks(eventIds)})`, eventIds)).map((row) => String(row.event_id)));
}

/** Los eventos de muestra de este servidor: los que autorizan solos a cualquier celular. */
export async function sampleEventIds(): Promise<string[]> {
  if (!(await tablesReady())) return [];
  return (await getDb().all("SELECT event_id FROM event_gates WHERE auto_authorize = ?", [true])).map((row) => String(row.event_id));
}

/** Quien organiza elige la puerta, antes de publicar. `autoAuthorize`, solo desde el guion que crea el evento de muestra. */
export async function chooseGate(eventId: string, { autoAuthorize = false }: { autoAuthorize?: boolean } = {}): Promise<void> {
  if (!(await tablesReady())) throw new Error("Falta correr la migración 032 para elegir la puerta");
  await getDb().run("INSERT INTO event_gates (event_id, auto_authorize, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", [eventId, autoAuthorize, now()]);
}

/** Se arrepiente. Con el contrato creado ya no hace nada, y devuelve false. */
export async function unchooseGate(eventId: string): Promise<boolean> {
  return (await tablesReady()) && (await getDb().run("DELETE FROM event_gates WHERE event_id = ? AND contract_id IS NULL", [eventId])) > 0;
}

/** La puerta de un borrador vuelve a quedar elegida y sin crear. Las credenciales que pasaban por ella se sueltan aparte. */
export async function forgetGateContract(eventId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.run("DELETE FROM gate_passes WHERE event_id = ?", [eventId]);
    await tx.run("UPDATE event_gates SET contract_id = NULL, pool_contract = NULL, closes_at = NULL WHERE event_id = ?", [eventId]);
  });
}

export async function setGateContract(eventId: string, gate: { contractId: string; poolContract: string; closesAt: string }): Promise<void> {
  await getDb().run("UPDATE event_gates SET contract_id = ?, pool_contract = ?, closes_at = ? WHERE event_id = ? AND contract_id IS NULL", [gate.contractId, gate.poolContract, gate.closesAt, eventId]);
}

/** Anota un contrato de credenciales ya sumado a la puerta del evento. */
export async function addGatePass(eventId: string, contractId: string): Promise<void> {
  await getDb().run("INSERT INTO gate_passes (contract_id, event_id) VALUES (?, ?) ON CONFLICT DO NOTHING", [contractId, eventId]);
}

/** Los contratos de credenciales que reconoce la puerta del evento. */
export async function listGatePasses(eventId: string): Promise<string[]> {
  if (!(await tablesReady())) return [];
  return (await getDb().all("SELECT contract_id FROM gate_passes WHERE event_id = ? ORDER BY contract_id", [eventId])).map((row) => String(row.contract_id));
}

/** La puerta por la que entra quien tiene una credencial de ese contrato, o null si entra como siempre. */
export async function gateOfPass(contractId: string): Promise<string | null> {
  if (!(await tablesReady())) return null;
  const row = await getDb().one("SELECT g.contract_id FROM gate_passes p JOIN event_gates g ON g.event_id = p.event_id WHERE p.contract_id = ?", [contractId]);
  return text(row?.contract_id);
}

// ---------- El pozo de cada evento ----------

export interface EventPool {
  eventId: string;
  /** La cuenta de quien auspicia. */
  sponsor: string;
  /** Quién tiene la llave de esa cuenta. server: es de prueba y la guarda este servidor. phone: quien auspicia, en su celular. */
  heldBy: "server" | "phone";
  /** Los montos, en la unidad mínima del activo. */
  perPerson: bigint;
  maxPeople: number;
  advance: bigint;
  /** El puesto de quien auspicia en la puerta, o null si todavía no se abrió. */
  station: number | null;
  /** La transacción que abrió el pozo, apenas se mandó. */
  openTx: string | null;
  /** El número del pozo en su contrato. Con número, está abierto. */
  poolId: number | null;
  /** La transacción del último pago a quien organiza que mandó este servidor. */
  paidTx: string | null;
  createdAt: string;
}

/** Un pozo abierto: el que hace que la gente se cuente. */
export type OpenPool = EventPool & { station: number; poolId: number };
export const isOpen = (pool: EventPool | null): pool is OpenPool => pool !== null && pool.poolId !== null && pool.station !== null;

const secretContext = (eventId: string) => `event_pools.sponsor_secret:${eventId}`;

function rowToPool(row: Row): EventPool {
  return {
    eventId: String(row.event_id),
    sponsor: String(row.sponsor_account),
    heldBy: row.sponsor_secret === null ? "phone" : "server",
    perPerson: BigInt(String(row.per_person)),
    maxPeople: Number(row.max_people),
    advance: BigInt(String(row.advance)),
    station: number(row.station),
    openTx: text(row.open_tx),
    poolId: number(row.pool_id),
    paidTx: text(row.paid_tx),
    createdAt: String(row.created_at),
  };
}

export async function getEventPool(eventId: string): Promise<EventPool | null> {
  if (!(await tablesReady())) return null;
  const row = await getDb().one("SELECT * FROM event_pools WHERE event_id = ?", [eventId]);
  return row ? rowToPool(row) : null;
}

/** La llave de la cuenta de prueba que auspicia, solo para firmar. La de quien auspicia con su celular no está acá ni en ningún lado del servidor. */
export async function sponsorSecret(eventId: string): Promise<string> {
  const db = getDb();
  const row = await db.one("SELECT sponsor_secret FROM event_pools WHERE event_id = ?", [eventId]);
  if (!row) throw new Error(`El evento ${eventId} no tiene pozo`);
  if (row.sponsor_secret === null) throw new Error(`La llave de quien auspicia el evento ${eventId} está en su celular`);
  return db.secrets.openText(row.sponsor_secret, secretContext(eventId));
}

/** Se guarda antes de tocar la red: si algo falla a mitad de camino, el próximo intento sigue con la misma cuenta. */
export async function saveEventPool(input: Pick<EventPool, "eventId" | "sponsor" | "perPerson" | "maxPeople" | "advance"> & { secret: string }): Promise<EventPool> {
  const db = getDb();
  await db.run("INSERT INTO event_pools (event_id, sponsor_account, sponsor_secret, per_person, max_people, advance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", [
    input.eventId,
    input.sponsor,
    db.secrets.sealText(input.secret, secretContext(input.eventId)),
    Number(input.perPerson),
    input.maxPeople,
    Number(input.advance),
    now(),
  ]);
  return (await getEventPool(input.eventId)) as EventPool;
}

/** El que abrió quien auspicia con su celular. Se anota con la plata ya adentro, y sin ninguna llave. */
export async function savePhonePool(pool: Pick<EventPool, "eventId" | "sponsor" | "perPerson" | "maxPeople" | "advance" | "createdAt"> & { station: number; openTx: string; poolId: number }): Promise<void> {
  await getDb().run(
    "INSERT INTO event_pools (event_id, sponsor_account, sponsor_secret, per_person, max_people, advance, station, open_tx, pool_id, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
    [pool.eventId, pool.sponsor, Number(pool.perPerson), pool.maxPeople, Number(pool.advance), pool.station, pool.openTx, pool.poolId, pool.createdAt],
  );
}

/** Suelta el que se empezó con la cuenta de prueba y no llegó a depositar: para que la plata la ponga quien auspicia. */
export async function dropUnpaidPool(eventId: string): Promise<void> {
  await getDb().run("DELETE FROM event_pools WHERE event_id = ? AND open_tx IS NULL AND pool_id IS NULL", [eventId]);
}

/** Cambia los montos, mientras el depósito no se haya mandado: si no se consiguió la plata, se puede probar con menos. */
export async function changePoolTerms(eventId: string, terms: Pick<EventPool, "perPerson" | "maxPeople" | "advance">): Promise<void> {
  await getDb().run("UPDATE event_pools SET per_person = ?, max_people = ?, advance = ? WHERE event_id = ? AND open_tx IS NULL AND pool_id IS NULL", [Number(terms.perPerson), terms.maxPeople, Number(terms.advance), eventId]);
}

export interface KnownPool {
  eventId: string;
  autoAuthorize: boolean;
  paidTx: string | null;
  /** server: los celulares los autoriza el panel, o nadie en el evento de muestra. phone: quien auspicia, con la llave de su celular. */
  heldBy: EventPool["heldBy"];
}

/** Si ese pozo es de un evento de este servidor. Null si lo abrió otra persona por su cuenta, o en el evento de práctica. */
export async function ownPool(gate: string, sponsor: string): Promise<KnownPool | null> {
  if (!(await tablesReady())) return null;
  const row = await getDb().one(
    "SELECT p.event_id, p.paid_tx, p.sponsor_secret IS NULL AS on_phone, g.auto_authorize FROM event_pools p JOIN event_gates g ON g.event_id = p.event_id WHERE p.sponsor_account = ? AND g.contract_id = ?",
    [sponsor, gate],
  );
  return row ? { eventId: String(row.event_id), autoAuthorize: Boolean(row.auto_authorize), paidTx: text(row.paid_tx), heldBy: row.on_phone ? "phone" : "server" } : null;
}

/** Lo que la red fue contestando al abrirlo y al pagar. */
export async function markEventPool(eventId: string, mark: { station?: number; openTx?: string | null; poolId?: number; paidTx?: string }): Promise<void> {
  const columns = { station: mark.station, open_tx: mark.openTx, pool_id: mark.poolId, paid_tx: mark.paidTx };
  const set = Object.entries(columns).filter((entry): entry is [string, string | number | null] => entry[1] !== undefined);
  if (set.length > 0) await getDb().run(`UPDATE event_pools SET ${set.map(([name]) => `${name} = ?`).join(", ")} WHERE event_id = ?`, [...set.map(([, value]) => value), eventId]);
}

// ---------- Los celulares que leen ----------

/** Cuántos celulares pueden esperar autorización a la vez en un evento: anotarse pide solo el código de la puerta. */
export const MAX_WAITING_SCANNERS = 20;

export interface ScannerKey {
  /** La llave pública del celular, en base64url. */
  key: string;
  scannerId: string;
  firstSeenAt: string;
  status: "waiting" | "active" | "retired";
  validFrom: string | null;
  validUntil: string | null;
}

function rowToScanner(row: Row): ScannerKey {
  const validFrom = text(row.valid_from);
  const validUntil = text(row.valid_until);
  return {
    key: String(row.public_key),
    scannerId: String(row.scanner_id),
    firstSeenAt: String(row.first_seen_at),
    status: validFrom === null ? "waiting" : Date.parse(validUntil as string) > Date.now() ? "active" : "retired",
    validFrom,
    validUntil,
  };
}

/**
 * Anota la llave de un celular de la puerta, si no estaba. Con demasiados en espera no la anota, y devuelve null. Si el mismo
 * celular esperaba con otra que no leyó a nadie (se borraron los datos del navegador), la nueva toma su lugar. `from`: la
 * conexión de quien pide, para que una sola no llene la espera.
 */
export async function noteScannerKey(eventId: string, key: string, scannerId: string, from?: string): Promise<ScannerKey | null> {
  const known = await getScannerKey(eventId, key);
  if (known) return known;
  const db = getDb();
  if (from && (await newScannerKeysFrom().take(`${eventId}:${from}`)) > 0) return null;
  if (scannerId) await db.run("DELETE FROM scanner_keys WHERE event_id = ? AND scanner_id = ? AND valid_from IS NULL AND public_key NOT IN (SELECT scanner_key FROM presences WHERE event_id = ?)", [eventId, scannerId, eventId]);
  const waiting = await db.one("SELECT COUNT(*) AS n FROM scanner_keys WHERE event_id = ? AND valid_from IS NULL", [eventId]);
  if (Number(waiting?.n ?? 0) >= MAX_WAITING_SCANNERS || (await newScannerKeys().take(eventId)) > 0) return null;
  await db.run("INSERT INTO scanner_keys (event_id, public_key, scanner_id, first_seen_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", [eventId, key, scannerId, now()]);
  return getScannerKey(eventId, key);
}

export async function getScannerKey(eventId: string, key: string): Promise<ScannerKey | null> {
  const row = await getDb().one("SELECT * FROM scanner_keys WHERE event_id = ? AND public_key = ?", [eventId, key]);
  return row ? rowToScanner(row) : null;
}

/** Los celulares de la puerta del evento, en el orden en que llegaron. */
export async function listScannerKeys(eventId: string): Promise<ScannerKey[]> {
  if (!(await tablesReady())) return [];
  return (await getDb().all("SELECT * FROM scanner_keys WHERE event_id = ? ORDER BY first_seen_at, public_key", [eventId])).map(rowToScanner);
}

/** Saca de la espera a un celular que nadie va a autorizar. Lo que leyó no cuenta. False si no estaba o ya se había autorizado. */
export async function discardScannerKey(eventId: string, key: string): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    if ((await tx.run("DELETE FROM scanner_keys WHERE event_id = ? AND public_key = ? AND valid_from IS NULL", [eventId, key])) === 0) return false;
    await tx.run("UPDATE presences SET status = 'invalid' WHERE event_id = ? AND scanner_key = ? AND status = 'waiting'", [eventId, key]);
    return true;
  });
}

/** Desde y hasta cuándo cuenta lo que lee. */
export async function setScannerTerm(eventId: string, key: string, term: { from: string; until: string; txHash: string }): Promise<void> {
  await getDb().run("UPDATE scanner_keys SET valid_from = ?, valid_until = ?, tx_hash = ? WHERE event_id = ? AND public_key = ?", [term.from, term.until, term.txHash, eventId, key]);
}

// ---------- Los celulares de quienes asisten ----------

/** Cuántos celulares se certifican por credencial: alcanza para cambiar de navegador, y no para repartirla. */
export const MAX_PHONES_PER_PASS = 5;

/** Anota la llave de un celular para esa credencial. False si ya tiene el máximo; repetir una que está vale siempre. */
export async function addPhoneKey(passId: string, key: string): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    // El candado del pase pone en fila dos pedidos a la vez: sin él, los dos cuentan cuatro y entran los dos.
    if (tx.dialect === "postgres") await tx.one("SELECT id FROM passes WHERE id = ? FOR UPDATE", [passId]);
    const known = (await tx.all("SELECT public_key FROM phone_keys WHERE pass_id = ?", [passId])).map((row) => String(row.public_key));
    if (known.includes(key)) return true;
    if (known.length >= MAX_PHONES_PER_PASS) return false;
    await tx.run("INSERT INTO phone_keys (pass_id, public_key, created_at) VALUES (?, ?, ?)", [passId, key, now()]);
    return true;
  });
}

// ---------- Las lecturas con las tres firmas ----------

export interface Presence {
  clientId: string;
  passId: string;
  scannerKey: string;
  reading: SignedReading;
}

/** Una que se puede mandar, con la hora hasta la que vale el celular que la leyó. */
export type ReadyPresence = Presence & { validUntil: string | null };

/** Guarda una lectura ya comprobada, para mandarla después. Repetir la misma no hace nada. */
export async function savePresence(eventId: string, p: Presence): Promise<void> {
  const db = getDb();
  await db.run(`INSERT INTO presences (client_id, event_id, pass_id, scanner_key, reading_json, status, created_at) VALUES (?, ?, ?, ?, ${jsonParam(db)}, 'waiting', ?) ON CONFLICT DO NOTHING`, [
    p.clientId,
    eventId,
    p.passId,
    p.scannerKey,
    JSON.stringify(p.reading),
    now(),
  ]);
}

/** Si ya se guardó alguna lectura de esa credencial, cuente o no. */
export async function hasReading(eventId: string, passId: string): Promise<boolean> {
  return (await getDb().one("SELECT 1 AS yes FROM presences WHERE event_id = ? AND pass_id = ?", [eventId, passId])) !== null;
}

/**
 * Las que se pueden mandar: esperan, y su celular ya está autorizado (o lo estuvo: lo leído antes de retirarlo vale). Con
 * `anyScanner`, también las de un celular que todavía espera: en el evento de muestra se autoriza solo.
 */
export async function listReadyPresences(eventId: string, { anyScanner = false } = {}): Promise<ReadyPresence[]> {
  const rows = await getDb().all(
    `SELECT r.*, k.valid_until FROM presences r JOIN scanner_keys k ON k.event_id = r.event_id AND k.public_key = r.scanner_key
     WHERE r.event_id = ? AND r.status = 'waiting' ${anyScanner ? "" : "AND k.valid_from IS NOT NULL "}ORDER BY r.created_at, r.client_id`,
    [eventId],
  );
  return rows.map((row) => ({ clientId: String(row.client_id), passId: String(row.pass_id), scannerKey: String(row.scanner_key), reading: readJson<SignedReading>(row.reading_json), validUntil: text(row.valid_until) }));
}

export async function markPresence(clientId: string, mark: { status: "counted" | "invalid"; code: number | null; txHash: string | null }): Promise<void> {
  await getDb().run("UPDATE presences SET status = ?, code = ?, tx_hash = ? WHERE client_id = ?", [mark.status, mark.code, mark.txHash, clientId]);
}

/** Si alguna lectura de esa credencial ya figura como contada. */
export async function hasCounted(eventId: string, passId: string): Promise<boolean> {
  return (await getDb().one("SELECT 1 AS yes FROM presences WHERE event_id = ? AND pass_id = ? AND status = 'counted'", [eventId, passId])) !== null;
}

/** La transacción donde esa credencial contó. Null si no contó, o si la red dijo que ya estaba contada y no se sabe en cuál. */
export async function countedTx(eventId: string, passId: string): Promise<string | null> {
  const row = await getDb().one("SELECT tx_hash FROM presences WHERE event_id = ? AND pass_id = ? AND status = 'counted' AND tx_hash IS NOT NULL ORDER BY created_at", [eventId, passId]);
  return row ? String(row.tx_hash) : null;
}

/** Qué número de persona contada es la de esa credencial, por orden de lectura. Null si no contó. */
export async function countedPlace(eventId: string, passId: string): Promise<number | null> {
  const row = await getDb().one(
    `SELECT COUNT(DISTINCT pass_id) AS n FROM presences WHERE event_id = ? AND status = 'counted'
       AND created_at <= (SELECT MIN(created_at) FROM presences WHERE event_id = ? AND pass_id = ? AND status = 'counted')`,
    [eventId, eventId, passId],
  );
  return Number(row?.n ?? 0) || null;
}

/** Cuántas personas contaron, y cuántas se leyeron y todavía no. Una persona leída dos veces es una. */
export async function presenceCounts(eventId: string): Promise<{ counted: number; waiting: number }> {
  if (!(await tablesReady())) return { counted: 0, waiting: 0 };
  const row = await getDb().one(
    `SELECT COUNT(DISTINCT CASE WHEN status = 'counted' THEN pass_id END) AS counted,
       COUNT(DISTINCT CASE WHEN status = 'waiting' AND pass_id NOT IN (SELECT c.pass_id FROM presences c WHERE c.event_id = ? AND c.status = 'counted') THEN pass_id END) AS waiting
     FROM presences WHERE event_id = ?`,
    [eventId, eventId],
  );
  return { counted: Number(row?.counted ?? 0), waiting: Number(row?.waiting ?? 0) };
}
