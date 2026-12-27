// Las votaciones guardadas (tabla ballots, 030-votacion.sql). Solo lo que escribió quien organiza y en qué contrato
// se vota: quién se anotó y qué se votó no pasa nunca por la base.
import { randomUUID } from "node:crypto";
import { getDb, jsonParam, marks, readJson, type Row } from "../base/index.ts";

export interface Ballot {
  id: string;
  eventId: string;
  contractId: string;
  question: string;
  /** Los nombres de las opciones, en el orden de sus números en el contrato. */
  options: string[];
  minEnrolled: number;
  status: "open" | "closed";
  createdAt: string;
  closedAt: string | null;
  deployTx: string | null;
}

const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

function rowToBallot(row: Row): Ballot {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    contractId: String(row.contract_id),
    question: String(row.question),
    options: readJson<string[]>(row.options_json),
    minEnrolled: Number(row.min_enrolled),
    status: row.status === "closed" ? "closed" : "open",
    createdAt: String(row.created_at),
    closedAt: text(row.closed_at),
    deployTx: text(row.deploy_tx),
  };
}

/**
 * Postgres se migra aparte del despliegue: hasta que corra la 030, el evento no tiene votaciones y la credencial y el
 * panel siguen andando como antes. SQLite migra al abrir.
 */
export async function ballotsReady(): Promise<boolean> {
  const db = getDb();
  if (db.dialect !== "postgres") return true;
  return Boolean((await db.one("SELECT to_regclass('ballots') IS NOT NULL AS ready"))?.ready);
}

/** Las votaciones del evento, de la más nueva a la más vieja. */
export async function listBallots(eventId: string): Promise<Ballot[]> {
  if (!(await ballotsReady())) return [];
  return (await getDb().all("SELECT * FROM ballots WHERE event_id = ? ORDER BY created_at DESC, id", [eventId])).map(rowToBallot);
}

/** De estos eventos, cuáles tienen alguna votación, abierta o cerrada. */
export async function eventsWithBallot(eventIds: readonly string[]): Promise<Set<string>> {
  if (eventIds.length === 0 || !(await ballotsReady())) return new Set();
  return new Set((await getDb().all(`SELECT DISTINCT event_id FROM ballots WHERE event_id IN (${marks(eventIds)})`, eventIds)).map((row) => String(row.event_id)));
}

/** Por su id o por la dirección de su contrato, que es como la pide el celular de quien vota (src/lib/voto/pedidos.ts). */
export async function getBallot(id: string): Promise<Ballot | null> {
  if (!(await ballotsReady())) return null;
  const row = await getDb().one("SELECT * FROM ballots WHERE id = ? OR contract_id = ?", [id, id]);
  return row ? rowToBallot(row) : null;
}

export async function saveBallot(input: Pick<Ballot, "eventId" | "contractId" | "question" | "options" | "minEnrolled" | "deployTx">): Promise<Ballot> {
  const db = getDb();
  const row = await db.one(
    `INSERT INTO ballots (id, event_id, contract_id, question, options_json, min_enrolled, status, created_at, deploy_tx)
     VALUES (?, ?, ?, ?, ${jsonParam(db)}, ?, 'open', ?, ?) RETURNING *`,
    [randomUUID(), input.eventId, input.contractId, input.question, JSON.stringify(input.options), input.minEnrolled, new Date().toISOString(), input.deployTx],
  );
  return rowToBallot(row!);
}

/** La marca como cerrada. Si ya lo estaba, conserva cuándo se cerró. */
export async function markBallotClosed(id: string): Promise<Ballot | null> {
  const row = await getDb().one("UPDATE ballots SET status = 'closed', closed_at = COALESCE(closed_at, ?) WHERE id = ? RETURNING *", [new Date().toISOString(), id]);
  return row ? rowToBallot(row) : null;
}

/** Cuántas personas entraron al evento, según el escáner. */
export async function countCheckedIn(eventId: string): Promise<number> {
  return Number((await getDb().one("SELECT COUNT(*) AS n FROM passes WHERE event_id = ? AND status = 'checked_in'", [eventId]))?.n ?? 0);
}
