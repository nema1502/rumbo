// Las horas de un evento, para "El día otra vez" (src/world/replay.ts): cuándo entró cada persona, cuándo contó para el
// auspicio, cada entrega, cada sello, y cuándo cerraron el sorteo y la votación. Solo horas, y cada lista ordenada por su
// cuenta: ninguna dice de quién es. De la votación van la apertura y el cierre. Ningún voto tiene hora, ni acá ni en la base.
import { earliestIso, isReadableDate } from "../../lib/fecha-iso.ts";
import { newYearOf } from "../../lib/medianoche.ts";
import type { DayLog } from "../../world/replay.ts";
import { getDb, type Row } from "../base/index.ts";
import { getEventPool, isOpen } from "../presencia/tablas.ts";
import type { EventRecord } from "../repo.ts";
import { getLiveState } from "../vivo.ts";
import { eventBallots } from "../voto/votacion.ts";
import { getFrozenRaffle } from "./lista-sorteo.ts";

/** Un instante, en milisegundos. Uno que no se puede leer vale como el inicio del evento: cuenta igual, y no rompe el día. */
type Read = (value: unknown) => number;

export async function readDay(event: EventRecord): Promise<DayLog> {
  const read: Read = (value) => Date.parse(isReadableDate(value) ? value : event.startsAt);
  const [entries, handed, stamps, counted, closings] = await Promise.all([
    readEntries(event.id, read),
    readHandedOut(event.id, read),
    readStamps(event.id, read),
    readCounted(event.id, read),
    readClosings(event, read),
  ]);
  // Los totales se leen al final: si alguien entra mientras tanto, falta en las horas y no sobra en los totales.
  const { world, benefits } = await getLiveState(event);

  const people = [...entries.map(({ at }) => at), ...[...handed.values()].flat(), ...stamps, ...counted];
  const start = people.length > 0 ? Math.min(...people) : Date.parse(event.startsAt);
  // Lo que se abrió antes de que llegara nadie ya estaba cuando empezó el día.
  const since = (at: number): number => Math.max(0, Math.round((at - start) / 1000));
  const sinceOrNull = (at: number | null): number | null => at && since(at);
  const inOrder = (times: readonly number[]): number[] => times.map(since).sort((a, b) => a - b);

  const lastThing = Math.max(start, ...people, ...Object.values(closings).map((at) => at ?? 0));
  return {
    startedAt: new Date(start).toISOString(),
    entered: inOrder(entries.map(({ at }) => at)),
    counted: inOrder(counted),
    stamps: inOrder(stamps),
    raffled: inOrder(entries.filter(({ inRaffle }) => inRaffle).map(({ at }) => at)),
    served: benefits.map(({ granted: _, ...benefit }) => ({ ...benefit, at: inOrder(handed.get(benefit.id) ?? []) })),
    voteOpened: sinceOrNull(closings.voteOpened),
    voteClosed: sinceOrNull(closings.voteClosed),
    raffleLocked: sinceOrNull(closings.raffleLocked),
    raffleDrawn: sinceOrNull(closings.raffleDrawn),
    midnight: midnightSince(event, start),
    ended: world.ended ? since(Math.max(lastThing, event.endsAt ? Date.parse(event.endsAt) : 0)) : null,
    final: world,
  };
}

/** Cuándo cambió el año, en segundos desde `start`. Sin redondear: la cuenta regresiva termina justo a las doce. */
function midnightSince(event: EventRecord, start: number): number | null {
  const at = newYearOf(event)?.at;
  return at !== undefined && at > start && at <= Date.now() ? (at - start) / 1000 : null;
}

/** La hora de una lectura: la del celular que leyó o, si iba adelantado, la de cuando llegó. */
const scanTime = (row: Row, read: Read): number => read(earliestIso(String(row.scanned_at), String(row.received_at)));

async function readEntries(eventId: string, read: Read): Promise<{ at: number; inRaffle: boolean }[]> {
  const rows = await getDb().all(
    `SELECT COALESCE(p.checked_in_at, p.activated_at, p.created_at) AS at, p.revoked_at, t.credential_kind
     FROM passes p JOIN ticket_types t ON t.id = p.ticket_type_id WHERE p.event_id = ? AND p.status = 'checked_in'`,
    [eventId],
  );
  // En el sorteo participan los mismos que en countRaffleParticipants: quienes asisten y no se dieron de baja.
  return rows.map((row) => ({ at: read(row.at), inRaffle: row.credential_kind === "attendee" && !row.revoked_at }));
}

/** Las entregas de cada canje. Una persona cuenta una vez por canje, como en la pantalla. */
async function readHandedOut(eventId: string, read: Read): Promise<Map<string, number[]>> {
  const rows = await getDb().all(
    `SELECT benefit_id, MIN(scanned_at) AS scanned_at, MIN(received_at) AS received_at FROM redemptions
     WHERE event_id = ? AND duplicate = FALSE GROUP BY benefit_id, pass_id`,
    [eventId],
  );
  const byBenefit = Map.groupBy(rows, (row) => String(row.benefit_id));
  return new Map([...byBenefit].map(([id, handed]) => [id, handed.map((row) => scanTime(row, read))]));
}

async function readStamps(eventId: string, read: Read): Promise<number[]> {
  return (await getDb().all("SELECT scanned_at, received_at FROM stand_visits WHERE event_id = ?", [eventId])).map((row) => scanTime(row, read));
}

/** Cuándo llegó la lectura por la que cada persona contó. */
async function readCounted(eventId: string, read: Read): Promise<number[]> {
  if (!isOpen(await getEventPool(eventId))) return [];
  const rows = await getDb().all("SELECT MIN(created_at) AS at FROM presences WHERE event_id = ? AND status = 'counted' GROUP BY pass_id", [eventId]);
  return rows.map((row) => read(row.at));
}

type Closings = Record<"voteOpened" | "voteClosed" | "raffleLocked" | "raffleDrawn", number | null>;

async function readClosings(event: EventRecord, read: Read): Promise<Closings> {
  const [[ballot], raffle, drawn] = await Promise.all([
    eventBallots(event.id),
    getFrozenRaffle(event.id),
    getDb().one("SELECT MAX(created_at) AS at FROM raffle_winners WHERE event_id = ?", [event.id]),
  ]);
  const readOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : read(value));
  return {
    voteOpened: readOrNull(ballot?.createdAt),
    voteClosed: readOrNull(ballot?.closedAt),
    raffleLocked: readOrNull(raffle?.at),
    raffleDrawn: readOrNull(drawn?.at),
  };
}
