// Los totales que mueven la isla de un evento (WorldState): lo que la pantalla en vivo ya cuenta, y lo que a la isla le
// falta. Son conteos: por acá no pasa ningún nombre, ni el código de una credencial, ni la hora de un voto.
import { withoutFinish } from "../../components/scene/person/character.ts";
import { stationCodesExpireAt } from "../../lib/station-code.ts";
import { handedOut, type Served } from "../../world/tables.ts";
import { MAX_FIGURES, type WorldSponsor, type WorldState, type WorldVote } from "../../world/types.ts";
import { getDb } from "../base/index.ts";
import { describeForLog } from "../log.ts";
import { eventCharacters } from "../personaje.ts";
import type { PoolView } from "../pozo.ts";
import { eventPoolNumbers } from "../presencia/pozo-evento.ts";
import { getEventPool, isOpen, presenceCounts, type OpenPool } from "../presencia/tablas.ts";
import type { EventRecord } from "../repo.ts";
import { fromStroops } from "../stellar.ts";
import type { BallotOnChain } from "../voto/contrato.ts";
import { forgetCopy, readBallot } from "../voto/lectura.ts";
import type { Ballot } from "../voto/tabla.ts";
import { eventBallots } from "../voto/votacion.ts";
import { remembered } from "./memoria.ts";

/** Los personajes que armaron quienes entraron, y en qué lugar de esa lista está quien ganó el sorteo. */
export type Dressed = Pick<WorldState, "characters" | "champion">;

/**
 * Cuándo supo el servidor que esa persona entró. No es la hora en que la leyeron: una lectura sin señal sube más tarde, y les correría la
 * ropa a quienes ya están en la pared.
 */
const KNOWN_SINCE = "COALESCE((SELECT MIN(c.received_at) FROM checkins c WHERE c.pass_id = p.id), p.checked_in_at, p.activated_at, p.created_at)";

/** Solo las entradas más recientes, en orden de llegada. Un lugar vacío no desplaza a quien viene detrás. */
export function recentCharacters(eventId: string): Promise<Dressed | null> {
  return orNothing("los personajes", eventId, async (id) => {
    const codes = await eventCharacters(id);
    if (!codes.size) return null;
    const rows = await getDb().all(
      `SELECT CASE WHEN d.hidden = TRUE OR p.revoked_at IS NOT NULL THEN NULL ELSE p.id END AS visible,
         (SELECT w.pass_id FROM raffle_winners w WHERE w.event_id = p.event_id ORDER BY w.created_at DESC LIMIT 1) AS winner
       FROM passes p LEFT JOIN route_display d ON d.pass_id = p.id
       WHERE p.event_id = ? AND p.status = 'checked_in'
       ORDER BY ${KNOWN_SINCE} DESC, p.id DESC LIMIT ?`,
      [id, MAX_FIGURES],
    );
    const shown = rows.reverse();
    const characters = shown.map(({ visible }) => {
      const code = codes.get(String(visible));
      return code ? withoutFinish(code) : null;
    });
    // Quien eligió no salir en la pantalla tampoco sale por ganar
    const champion = shown.findIndex(({ visible, winner }) => visible !== null && visible === winner);
    return characters.some(Boolean) ? { characters, ...(champion >= 0 && { champion }) } : null;
  });
}

/** Lo que la pantalla en vivo ya contó. */
export interface AlreadyCounted {
  issued: number;
  entered: number;
  served: readonly Served[];
  /** Quiénes participan del sorteo, y si su lista ya se congeló. Null si el evento no tiene sorteo. */
  raffle: { eligible: number; frozen: boolean } | null;
}

export async function worldState(event: EventRecord, counted: AlreadyCounted): Promise<WorldState> {
  const [{ stamps, winner }, sponsor, vote] = await Promise.all([
    countStampsAndWinner(event.id),
    orNothing("el auspicio", event.id, sponsorOf),
    orNothing("la votación", event.id, voteOf),
  ]);
  return {
    registered: counted.issued,
    entered: counted.entered,
    handed: handedOut(counted.served),
    stamps,
    sponsor,
    vote,
    raffle: counted.raffle && { ...counted.raffle, winner },
    ended: hasEnded(event),
  };
}

/** Si ya terminó. Uno sin hora de final termina cuando vencen los códigos de sus puestos: desde ahí nadie más escanea. */
export function hasEnded(event: Pick<EventRecord, "startsAt" | "endsAt">, now: number = Date.now()): boolean {
  return now >= (event.endsAt ? Date.parse(event.endsAt) : stationCodesExpireAt(event));
}

/** El auspicio o la votación que fallan no apagan la isla: esa parte falta, y lo demás sigue. */
async function orNothing<T>(what: string, eventId: string, read: (eventId: string) => Promise<T | null>): Promise<T | null> {
  try {
    return await read(eventId);
  } catch (error) {
    console.warn(`[vivo] No se pudo leer ${what} del evento ${eventId}: ${describeForLog(error)}`);
    return null;
  }
}

async function countStampsAndWinner(eventId: string): Promise<{ stamps: number; winner: number | null }> {
  const row = await getDb().one(
    `SELECT (SELECT COUNT(*) FROM stand_visits WHERE event_id = ?) AS stamps,
       (SELECT p.chain_number FROM raffle_winners w JOIN passes p ON p.id = w.pass_id
        WHERE w.event_id = ? ORDER BY w.created_at DESC LIMIT 1) AS winner`,
    [eventId, eventId],
  );
  // El número es el que dice la credencial de esa persona. Uno en cero es que el contrato todavía no lo confirmó.
  return { stamps: Number(row?.stamps ?? 0), winner: Number(row?.winner ?? 0) || null };
}

// ---------- El auspicio ----------

const askPool = remembered<PoolView>("cómo va un auspicio");

/** Null si nadie puso plata todavía. */
async function sponsorOf(eventId: string): Promise<WorldSponsor | null> {
  const pool = await getEventPool(eventId);
  if (!isOpen(pool)) return null;
  const [{ counted }, view] = await Promise.all([
    presenceCounts(eventId),
    askPool(eventId, async () => (await eventPoolNumbers(eventId))?.view ?? null),
  ]);
  return view?.closed ? settled(pool, view) : running(pool, counted);
}

/** Abierto, la cuenta la lleva la base: cada persona se ve apenas cuenta, sin esperar a la red. */
function running(pool: OpenPool, counted: number): WorldSponsor {
  const people = Math.min(counted, pool.maxPeople);
  const deposited = pool.perPerson * BigInt(pool.maxPeople);
  const earned = pool.perPerson * BigInt(people);
  const paid = earned > pool.advance ? earned : pool.advance;
  return {
    perPerson: fromStroops(pool.perPerson),
    deposited: fromStroops(deposited),
    paid: fromStroops(paid),
    returned: fromStroops(deposited - paid),
    counted: people,
    closed: false,
  };
}

/** Cerrado, vale lo que dice la red: a cuántas personas pagó y cuánto volvió. */
function settled(pool: OpenPool, view: PoolView): WorldSponsor {
  return {
    perPerson: fromStroops(pool.perPerson),
    deposited: view.deposited,
    paid: view.released,
    returned: view.refund,
    counted: view.people,
    closed: true,
  };
}

// ---------- La votación ----------

const askBallot = remembered<BallotOnChain>("cómo va una votación");

/** Mientras se vota, el número sube de a cinco: así nadie junta el último voto con la persona que acaba de votar. */
const VOTES_STEP = 5;

/** La última votación del evento, o null si no hay ninguna o la red no contestó. */
async function voteOf(eventId: string): Promise<WorldVote | null> {
  const [ballot] = await eventBallots(eventId);
  if (!ballot) return null;
  // El cierre lo sabe la base: al cambiar de estado se pregunta de nuevo, sin esperar los treinta segundos.
  const chain = await askBallot(`${ballot.contractId}:${ballot.status}`, () => readBallotNow(ballot));
  return chain && voteFrom(ballot, chain);
}

/** Recién cerrada, la copia de la votación puede ser de un segundo antes del cierre: el resultado se lee después. */
async function readBallotNow(ballot: Ballot): Promise<BallotOnChain> {
  const chain = await readBallot(ballot.contractId);
  if (ballot.status !== "closed" || chain.closed) return chain;
  forgetCopy(ballot.contractId);
  return readBallot(ballot.contractId);
}

function voteFrom({ id, question, options, status }: Ballot, chain: BallotOnChain): WorldVote {
  if (status !== "closed" && !chain.closed) {
    return { id, question, status: "open", voted: Math.floor(chain.votes / VOTES_STEP) * VOTES_STEP, results: null };
  }
  return { id, question, status: "closed", voted: chain.votes, results: options.map((label, i) => ({ label, votes: chain.tally[i] ?? 0 })) };
}
