// La lista de quienes participan en el sorteo: quienes entraron, en un formato que cualquiera puede comprobar. Acá no se
// sortea nada. La toma tal cual la pieza que sortea, con aleatoriedad comprobable. Quien organiza la congela antes (tabla
// raffle_lists, migración 014): desde ese momento la lista que se proyecta es la que se sortea, aunque alguien entre después.
import { createHash, randomUUID } from "node:crypto";
import { getDb, jsonParam, readJson, type Db } from "../base/index.ts";
import type { EventRecord } from "../repo.ts";

/**
 * Quiénes entran en el sorteo: solo las credenciales de asistente (lo de siempre), o todas las que entraron (también
 * oradores, staff, auspiciantes).
 */
export type RaffleScope = "attendees" | "all";

export interface RaffleList {
  event: string;
  generatedAt: string;
  /** Cuándo se congeló; null si es la lista viva de este momento, que cambia con cada entrada. */
  frozenAt: string | null;
  /** Quiénes entran: solo asistentes, o todas las credenciales que entraron. */
  scope: RaffleScope;
  /** Cuántas personas participan. */
  total: number;
  /** Los códigos de credencial de quienes participan, ordenados: sin nombres ni correos. */
  participants: string[];
  /** SHA-256 de los códigos separados por salto de línea, en ese orden. Publicarla antes del sorteo permite comprobar la lista después. */
  sha256: string;
  /** Cómo se calcula la huella, para que cualquiera la recalcule con los mismos códigos. */
  algorithm: string;
}

/** Cómo se calcula la huella, dicho para quien la quiera comprobar a mano. */
export const RAFFLE_ALGORITHM = "SHA-256 de los códigos unidos con \\n, sin salto final, ordenados letra por letra (A-Z2-7)";

/** La huella de una lista: la misma regla acá, en la prueba y en quien la verifica. */
export function raffleSha256(participants: string[]): string {
  return createHash("sha256").update(participants.join("\n"), "utf8").digest("hex");
}

/** De dónde salen quienes participan: las credenciales que entraron y no están dadas de baja, solo las de asistente o todas. */
function participantsSql(scope: RaffleScope, columns: string): string {
  return scope === "all"
    ? `SELECT ${columns} FROM passes p WHERE p.event_id = ? AND p.status = 'checked_in' AND p.revoked_at IS NULL`
    : `SELECT ${columns} FROM passes p JOIN ticket_types t ON t.id = p.ticket_type_id
       WHERE p.event_id = ? AND p.status = 'checked_in' AND p.revoked_at IS NULL AND t.credential_kind = 'attendee'`;
}

/**
 * Los códigos de quienes participan, ordenados. El orden se fija acá y no en la base: el de Postgres depende de su
 * configuración regional, y la huella tiene que dar lo mismo en cualquier motor.
 */
async function raffleParticipants(eventId: string, scope: RaffleScope): Promise<string[]> {
  const rows = await getDb().all(participantsSql(scope, "p.id"), [eventId]);
  return rows.map((r) => String(r.id)).sort();
}

/** Cuántas personas participarían si se congelara ahora. La pantalla lo pide cada tres segundos: se cuenta, no se baja la lista. */
export async function countRaffleParticipants(eventId: string, scope: RaffleScope): Promise<number> {
  return Number((await getDb().one(participantsSql(scope, "COUNT(*) AS n"), [eventId]))?.n ?? 0);
}

/**
 * La lista viva de quienes entraron, en el formato de un sorteo comprobable: solo los códigos de credencial (nada
 * personal), siempre en el mismo orden, con la huella SHA-256 de esa lista. Por defecto entran las credenciales de
 * asistente; con "all", también las de oradores, staff y auspiciantes. El nombre del ganador se busca a partir de
 * su código en el panel.
 */
export async function buildRaffleList(event: EventRecord, scope: RaffleScope = "attendees"): Promise<RaffleList> {
  const participants = await raffleParticipants(event.id, scope);
  return {
    event: event.slug,
    generatedAt: new Date().toISOString(),
    frozenAt: null,
    scope,
    total: participants.length,
    participants,
    sha256: raffleSha256(participants),
    algorithm: RAFFLE_ALGORITHM,
  };
}

/** Congelar, descongelar y anotar ganador comparten el candado del evento incluso sin lista.
 * SQLite ya serializa las transacciones; en Postgres la fila del evento existe aunque cambie la lista. */
export function withRaffleTransaction<T>(event: EventRecord, fn: (tx: Db) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    if (tx.dialect === "postgres") await tx.one("SELECT id FROM events WHERE id = ? FOR UPDATE", [event.id]);
    return fn(tx);
  });
}

export class RaffleWinnerRecorded extends Error {}

/** Dentro del candado del evento, incluso para ganadores anteriores a la migración 042. */
async function checkListChange(tx: Db, eventId: string): Promise<void> {
  if (await tx.one("SELECT 1 AS yes FROM raffle_winners WHERE event_id = ? LIMIT 1", [eventId])) {
    throw new RaffleWinnerRecorded("winner_recorded");
  }
}

/**
 * Congela la lista: la de este momento queda guardada con su hora y su huella, y desde ahora es la que se
 * proyecta y la que se exporta, aunque alguien entre después. Antes de anotar un ganador, congelar de nuevo la reemplaza (la anterior queda
 * guardada, pero ya no se muestra).
 */
export async function freezeRaffleList(event: EventRecord, scope: RaffleScope = "attendees"): Promise<RaffleList> {
  const list = await buildRaffleList(event, scope);
  return withRaffleTransaction(event, async (tx) => {
    await checkListChange(tx, event.id);
    // La última congelada debe ganar incluso si las dos llegaron en el mismo milisegundo.
    const previous = await tx.one("SELECT frozen_at FROM raffle_lists WHERE event_id = ? ORDER BY frozen_at DESC LIMIT 1", [event.id]);
    const frozenAt = new Date(Math.max(Date.now(), previous ? Date.parse(String(previous.frozen_at)) + 1 : 0)).toISOString();
    await tx.run(`INSERT INTO raffle_lists (id, event_id, frozen_at, scope, total, participants, sha256) VALUES (?, ?, ?, ?, ?, ${jsonParam(tx)}, ?)`, [
      randomUUID(),
      event.id,
      frozenAt,
      scope,
      list.total,
      JSON.stringify(list.participants),
      list.sha256,
    ]);
    return { ...list, generatedAt: frozenAt, frozenAt };
  });
}

/** Vuelve a la lista viva: se borran las congeladas del evento. Para cuando se congeló antes de tiempo. */
export async function thawRaffleList(event: EventRecord): Promise<void> {
  await withRaffleTransaction(event, async (tx) => {
    await checkListChange(tx, event.id);
    await tx.run("DELETE FROM raffle_lists WHERE event_id = ?", [event.id]);
  });
}

/** La lista congelada, como la ve la pantalla: cuándo, cuántos y la huella. Sin los códigos. */
export interface FrozenRaffle {
  at: string;
  scope: RaffleScope;
  total: number;
  sha256: string;
}

/** Lo mismo que getFrozenRaffleList sin traer los códigos: la pantalla lo pide cada tres segundos, y de la lista muestra esto. */
export async function getFrozenRaffle(eventId: string): Promise<FrozenRaffle | null> {
  const row = await getDb().one("SELECT frozen_at, scope, total, sha256 FROM raffle_lists WHERE event_id = ? ORDER BY frozen_at DESC LIMIT 1", [eventId]);
  return row ? { at: String(row.frozen_at), scope: scopeOf(row.scope), total: Number(row.total), sha256: String(row.sha256) } : null;
}
const scopeOf = (saved: unknown): RaffleScope => (saved === "all" ? "all" : "attendees");

/** La última lista congelada del evento, o null si no hay ninguna. */
export async function getFrozenRaffleList(event: EventRecord, db: Db = getDb()): Promise<RaffleList | null> {
  const row = await db.one("SELECT * FROM raffle_lists WHERE event_id = ? ORDER BY frozen_at DESC LIMIT 1", [event.id]);
  if (!row) return null;
  const at = String(row.frozen_at);
  return {
    event: event.slug,
    generatedAt: at,
    frozenAt: at,
    scope: scopeOf(row.scope),
    total: Number(row.total),
    participants: readJson<string[]>(row.participants),
    sha256: String(row.sha256),
    algorithm: RAFFLE_ALGORITHM,
  };
}

/** La lista que se sortea: la congelada si la hay (la que se proyectó); si no, la viva de este momento. */
export async function getRaffleList(event: EventRecord, scope: RaffleScope = "attendees"): Promise<RaffleList> {
  return (await getFrozenRaffleList(event)) ?? buildRaffleList(event, scope);
}

/**
 * La misma lista en CSV: dos líneas de comentario (el evento, la hora y la huella con su regla) y después número
 * de orden y código de credencial. Las columnas no se traducen: las lee un programa.
 */
export function raffleListCsv(list: RaffleList): string {
  const scope = list.scope === "all" ? "todas las credenciales que entraron" : "solo asistentes";
  const head = [
    `# evento ${list.event}, lista ${list.frozenAt ? "congelada" : "viva"} ${list.generatedAt}, ${scope}, ${list.total} participantes`,
    `# sha256 ${list.sha256} (${list.algorithm})`,
    "n,pass_id",
  ];
  return `${head.join("\r\n")}\r\n${list.participants.map((id, i) => `${i + 1},${id}`).join("\r\n")}${list.participants.length ? "\r\n" : ""}`;
}
