// In English: what is stored about a sponsor whose key lives on their phone: what they were given to sign, what was sent, and never
// their key.
//
// Lo que se guarda de quien auspicia con la llave en su celular (044-auspicio-celular.sql): quien juega en /auspiciar y quien
// auspicia un evento de verdad son la misma fila, y cada paso queda anotado para seguir donde se cortó. Sin la migración, todas las
// lecturas de acá contestan "no hay" y lo demás sigue igual.
import type { SignedReading } from "../../../lib/presencia-lectura.ts";
import type { SignRequest } from "../../../lib/sponsor/types.ts";
import { getDb, jsonParam, readJson, type Row, type SqlValue } from "../../base/index.ts";
import { newOpaqueId } from "../../cuenta-propia.ts";
import { solanaEnabled } from "../../solana/index.ts";

const now = (): string => new Date().toISOString();
const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const number = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const units = (v: unknown): bigint => BigInt(String(v));

let ready = false;

/** Postgres se migra aparte del despliegue: hasta que corra la 044 no hay nada de esto. Se recuerda que está, nunca que falta. */
export async function phoneTablesReady(): Promise<boolean> {
  if (solanaEnabled()) return false;
  if (ready) return true;
  const db = getDb();
  ready = db.dialect !== "postgres" || Boolean((await db.one("SELECT to_regclass('phone_sponsor_visits') IS NOT NULL AS ready"))?.ready);
  return ready;
}

/** Los montos de un auspicio, en la unidad mínima del activo. */
export interface Terms {
  perPerson: bigint;
  maxPeople: number;
  advance: bigint;
}

export interface PhoneSponsor extends Terms {
  id: string;
  eventId: string;
  /** game: juega en el evento de práctica. event: auspicia un evento de verdad. */
  kind: "game" | "event";
  /** El secreto de su enlace. Solo en `event`. */
  token: string | null;
  /** La cuenta que nació en su celular. Null si nadie tomó el enlace todavía. */
  account: string | null;
  /** La llave con la que su celular lee a la gente. Solo en `game`. */
  readerKey: string | null;
  station: number | null;
  /** Con número, la plata está en el contrato. */
  poolId: number | null;
  /** Lo que ya cobró quien organiza. Solo en `game`. */
  paid: bigint;
  /** Lo que volvió a su cuenta al terminar. */
  refunded: bigint | null;
  openedAt: string | null;
  closedAt: string | null;
}

/** Con su celular ya puesto: lo que hace falta para firmar. */
export type TakenSponsor = PhoneSponsor & { account: string };
export const isTaken = (sponsor: PhoneSponsor): sponsor is TakenSponsor => sponsor.account !== null;

function rowToSponsor(row: Row): PhoneSponsor {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    kind: row.kind as PhoneSponsor["kind"],
    token: text(row.token),
    account: text(row.account),
    readerKey: text(row.reader_key),
    perPerson: units(row.per_person),
    maxPeople: Number(row.max_people),
    advance: units(row.advance),
    station: number(row.station),
    poolId: number(row.pool_id),
    paid: units(row.paid),
    refunded: row.refunded === null ? null : units(row.refunded),
    openedAt: text(row.opened_at),
    closedAt: text(row.closed_at),
  };
}

async function oneSponsor(where: string, params: readonly SqlValue[]): Promise<PhoneSponsor | null> {
  if (!(await phoneTablesReady())) return null;
  const row = await getDb().one(`SELECT * FROM phone_sponsors WHERE ${where}`, params);
  return row ? rowToSponsor(row) : null;
}

export const getSponsorRow = (id: string) => oneSponsor("id = ?", [id]);

async function insert(sponsor: Pick<PhoneSponsor, "eventId" | "kind" | "token" | "account" | "readerKey"> & Terms): Promise<void> {
  await getDb().run(
    "INSERT INTO phone_sponsors (id, event_id, kind, token, account, reader_key, per_person, max_people, advance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
    [newOpaqueId(), sponsor.eventId, sponsor.kind, sponsor.token, sponsor.account, sponsor.readerKey, Number(sponsor.perPerson), sponsor.maxPeople, Number(sponsor.advance), now()],
  );
}

/** Lo que la red contestó. Lo que no se dice, queda. */
export async function markSponsor(id: string, mark: { station?: number; poolId?: number; paid?: bigint; refunded?: bigint; openedAt?: string; closedAt?: string; readerKey?: string }): Promise<void> {
  const amount = (value: bigint | undefined) => (value === undefined ? undefined : Number(value));
  const columns = { station: mark.station, pool_id: mark.poolId, paid: amount(mark.paid), refunded: amount(mark.refunded), opened_at: mark.openedAt, closed_at: mark.closedAt, reader_key: mark.readerKey };
  const set = Object.entries(columns).filter((entry): entry is [string, string | number] => entry[1] !== undefined);
  if (set.length > 0) await getDb().run(`UPDATE phone_sponsors SET ${set.map(([name]) => `${name} = ?`).join(", ")} WHERE id = ?`, [...set.map(([, value]) => value), id]);
}

// ---------- El juego ----------

/** El juego sin terminar de esa cuenta, si tiene uno. */
export const openGame = (eventId: string, account: string) => oneSponsor("kind = 'game' AND event_id = ? AND account = ? AND closed_at IS NULL", [eventId, account]) as Promise<TakenSponsor | null>;

/** El último que terminó, para mostrar cómo quedó. */
export const lastGame = (eventId: string, account: string) =>
  oneSponsor("kind = 'game' AND event_id = ? AND account = ? AND closed_at IS NOT NULL ORDER BY closed_at DESC LIMIT 1", [eventId, account]) as Promise<TakenSponsor | null>;

/** Uno nuevo. Si esa cuenta ya tenía uno sin terminar (dos pestañas a la vez), es ese. */
export async function createGame(game: Terms & { eventId: string; account: string; readerKey: string }): Promise<TakenSponsor> {
  await insert({ ...game, kind: "game", token: null });
  return (await openGame(game.eventId, game.account)) as TakenSponsor;
}

/** El juego que abrió ese auspicio en esa puerta, o null. */
export const gameAt = (gate: string, poolId: number) => oneSponsor("kind = 'game' AND pool_id = ? AND event_id = (SELECT event_id FROM event_gates WHERE contract_id = ?)", [poolId, gate]);

export async function gamesSince(iso: string): Promise<number> {
  return Number((await getDb().one("SELECT COUNT(*) AS n FROM phone_sponsors WHERE kind = 'game' AND created_at > ?", [iso]))?.n ?? 0);
}

// ---------- Quien auspicia un evento de verdad ----------

/** La página de quien auspicia: el enlace que le manda quien organiza. */
export const invitePath = (token: string): string => `/auspiciar/${token}`;

export const invitedTo = (eventId: string) => oneSponsor("kind = 'event' AND event_id = ?", [eventId]);
export const invitedWith = (token: string) => oneSponsor("kind = 'event' AND token = ?", [token]);

/** Con lo que ya se invitó, cambia los montos: el enlace que se mandó sigue siendo el mismo. */
export async function saveInvite(eventId: string, token: string, terms: Terms): Promise<void> {
  await insert({ eventId, kind: "event", token, account: null, readerKey: null, ...terms });
  await getDb().run("UPDATE phone_sponsors SET per_person = ?, max_people = ?, advance = ? WHERE kind = 'event' AND event_id = ? AND account IS NULL", [Number(terms.perPerson), terms.maxPeople, Number(terms.advance), eventId]);
}

/** La toma el celular de quien auspicia, con los montos que vio. False: ya la tenía otro, o los montos cambiaron recién. */
export async function takeInvite({ id, perPerson, maxPeople, advance }: PhoneSponsor, account: string): Promise<boolean> {
  return (await getDb().run("UPDATE phone_sponsors SET account = ? WHERE id = ? AND (account IS NULL OR account = ?) AND per_person = ? AND max_people = ? AND advance = ?", [account, id, account, Number(perPerson), maxPeople, Number(advance)])) > 0;
}

/** La corta, si la plata no se puso ni está en camino. */
export async function dropInvite(eventId: string): Promise<boolean> {
  return (
    (await getDb().run(
      `DELETE FROM phone_sponsors WHERE kind = 'event' AND event_id = ? AND pool_id IS NULL
         AND id NOT IN (SELECT sponsor_id FROM phone_sponsor_steps WHERE step = 'deposit' AND tx_hash IS NOT NULL)`,
      [eventId],
    )) > 0
  );
}

// ---------- Los pasos ----------

export interface SponsorStep {
  /** Lo que se le dio a firmar, tal cual. */
  request: SignRequest | null;
  /** La transacción que se mandó, anotada antes de mandarla. */
  txHash: string | null;
  sentAt: string | null;
  doneAt: string | null;
}

const rowToStep = (row: Row): SponsorStep => ({
  request: row.request_json === null ? null : readJson<SignRequest>(row.request_json),
  txHash: text(row.tx_hash),
  sentAt: text(row.sent_at),
  doneAt: text(row.done_at),
});

/** Todos, por nombre. */
export async function stepsOf(sponsorId: string): Promise<Map<string, SponsorStep>> {
  return new Map((await getDb().all("SELECT * FROM phone_sponsor_steps WHERE sponsor_id = ?", [sponsorId])).map((row) => [String(row.step), rowToStep(row)]));
}

/** Un pedido nuevo para ese paso: lo que se había mandado con el anterior ya no cuenta. */
export async function saveRequest(sponsorId: string, step: string, request: SignRequest | null): Promise<void> {
  const db = getDb();
  await db.run(
    `INSERT INTO phone_sponsor_steps (sponsor_id, step, request_json) VALUES (?, ?, ${jsonParam(db)})
     ON CONFLICT (sponsor_id, step) DO UPDATE SET request_json = excluded.request_json, tx_hash = NULL, sent_at = NULL, done_at = NULL`,
    [sponsorId, step, request && JSON.stringify(request)],
  );
}

/** Lo que se mandó. Null: no entró ni va a entrar. */
export async function markSent(sponsorId: string, step: string, txHash: string | null): Promise<void> {
  await getDb().run(
    `INSERT INTO phone_sponsor_steps (sponsor_id, step, tx_hash, sent_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (sponsor_id, step) DO UPDATE SET tx_hash = excluded.tx_hash, sent_at = excluded.sent_at`,
    [sponsorId, step, txHash, txHash && now()],
  );
}

export async function markDone(sponsorId: string, step: string): Promise<void> {
  await getDb().run("INSERT INTO phone_sponsor_steps (sponsor_id, step, done_at) VALUES (?, ?, ?) ON CONFLICT (sponsor_id, step) DO UPDATE SET done_at = excluded.done_at", [sponsorId, step, now()]);
}

// ---------- La gente que leyó quien juega ----------

export interface SponsorVisit {
  /** Su número entre la gente del evento de práctica. */
  person: number;
  reading: SignedReading;
  status: "waiting" | "counted" | "invalid";
  code: number | null;
  txHash: string | null;
  createdAt: string;
}

/** Guarda una lectura ya comprobada. Repetir a la misma persona no hace nada. */
export async function saveVisit(sponsorId: string, person: number, reading: SignedReading): Promise<void> {
  const db = getDb();
  await db.run(`INSERT INTO phone_sponsor_visits (sponsor_id, person, reading_json, created_at) VALUES (?, ?, ${jsonParam(db)}, ?) ON CONFLICT DO NOTHING`, [sponsorId, person, JSON.stringify(reading), now()]);
}

/** En el orden en que se leyeron. */
export async function visitsOf(sponsorId: string): Promise<SponsorVisit[]> {
  const rows = await getDb().all("SELECT * FROM phone_sponsor_visits WHERE sponsor_id = ? ORDER BY created_at, person", [sponsorId]);
  return rows.map((row) => ({ person: Number(row.person), reading: readJson<SignedReading>(row.reading_json), status: row.status as SponsorVisit["status"], code: number(row.code), txHash: text(row.tx_hash), createdAt: String(row.created_at) }));
}

export async function markVisit(sponsorId: string, person: number, mark: Pick<SponsorVisit, "status" | "code" | "txHash">): Promise<void> {
  await getDb().run("UPDATE phone_sponsor_visits SET status = ?, code = ?, tx_hash = ? WHERE sponsor_id = ? AND person = ?", [mark.status, mark.code, mark.txHash, sponsorId, person]);
}
