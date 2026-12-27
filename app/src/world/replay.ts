// "El día otra vez": las horas de verdad de un evento, contadas en un minuto. Recibe a qué hora pasó cada cosa, sin decir a
// quién, y contesta los totales de cualquier segundo de ese minuto.
//
// El minuto no se reparte parejo. En un taller pasa media hora sin que entre nadie y después entran treinta en diez
// minutos: una parte va por reloj, con los ratos vacíos recortados, y la otra por cuánto pasó, para que cada persona tenga
// su momento de cruzar el puente.
import { handedOut, tableOf, type Served } from "./tables.ts";
import type { WorldSponsor, WorldState, WorldVote } from "./types.ts";

/** Las horas de un evento: en segundos desde `startedAt`, y cada lista en orden. Ninguna dice de quién es. */
export interface DayLog {
  startedAt: string;
  entered: number[];
  /** Cuándo contó cada persona para el auspicio. */
  counted: number[];
  stamps: number[];
  /** Cuándo entró cada quien de los que participan en el sorteo. */
  raffled: number[];
  /** Los canjes, en el orden del evento, con la hora de cada entrega. */
  served: (Served & { at: number[] })[];
  voteOpened: number | null;
  voteClosed: number | null;
  raffleLocked: number | null;
  raffleDrawn: number | null;
  /** Null si el evento todavía no terminó. */
  ended: number | null;
  /** Cómo está ahora: los mismos totales de la pantalla en vivo. El día termina siempre en estos. */
  final: WorldState;
}

export interface ReplayFrame {
  world: WorldState;
  served: Served[];
}

/** Los momentos del día a los que se puede saltar. */
export type MomentId = "doors" | "food" | "vote" | "raffle" | "end";

export interface ReplayMoment {
  id: MomentId;
  second: number;
}

export interface Replay {
  /** Cuánto dura: un minuto, o menos si pasó poco. */
  seconds: number;
  /** Cómo iba el evento en ese segundo. */
  at(second: number): ReplayFrame;
  /** Qué hora era, en milisegundos. */
  clockAt(second: number): number;
  moments: ReplayMoment[];
}

export const REPLAY_SECONDS = 60;
/** Al principio, la isla con todos esperando; al final, cómo quedó. */
const OPENING = 2;
const ENDING = 6;
/** Cuánto antes de la primera entrada arranca el reloj, en segundos del día. */
const EARLY = 60;
/** Un rato sin nada no cuenta más que esto, en segundos del día: la noche de una hackatón no se mira. */
const LONGEST_GAP = 8 * 60;
/** La parte del minuto que va por reloj. El resto se reparte por lo que pasó. */
const CLOCK_SHARE = 0.4;
/** Lo que se lleva cada cosa, comparada con las demás: una entrada se mira, un sello casi no. */
const WEIGHT = { entered: 3, served: 1, counted: 0.25, stamp: 0.25, moment: 4 };
/** Con poca gente el minuto se achica: lo más que dura cada unidad de peso. Una entrada, un segundo y medio. */
const SECONDS_PER_WEIGHT = 0.5;
/** Los segundos que hay que quedarse mirando lo que pasa una sola vez: los faroles arman el resultado, alguien pasa al frente. */
const HOLD = { voteOpened: 1.5, voteClosed: 7, raffleLocked: 2.5, raffleDrawn: 5 };

/** Algo que pasó, y cuánto lugar se le hace. */
interface Beat {
  at: number;
  weight: number;
  hold: number;
}

/** En qué segundo del minuto va cada momento del día. Entre dos, el reloj corre parejo. */
interface Knot {
  second: number;
  at: number;
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

function beatsOf(log: DayLog): Beat[] {
  const each = (times: readonly number[], weight: number): Beat[] => times.map((at) => ({ at, weight, hold: 0 }));
  const once = (at: number | null, hold = 0): Beat[] => (at === null ? [] : [{ at, weight: WEIGHT.moment, hold }]);
  const beats = [
    ...each(log.entered, WEIGHT.entered),
    ...each(log.counted, WEIGHT.counted),
    ...each(log.stamps, WEIGHT.stamp),
    ...each(log.served.flatMap(({ at }) => at), WEIGHT.served),
    ...once(log.voteOpened, HOLD.voteOpened),
    ...once(log.voteClosed, HOLD.voteClosed),
    ...once(log.raffleLocked, HOLD.raffleLocked),
    ...once(log.raffleDrawn, HOLD.raffleDrawn),
    ...once(log.ended),
  ];
  return beats.sort((a, b) => a.at - b.at);
}

/** Reparte los segundos entre lo que pasó. */
function pace(beats: readonly Beat[], seconds: number): Knot[] {
  const gaps = beats.map(({ at }, i) => Math.min(at - (beats[i - 1]?.at ?? at), LONGEST_GAP));
  const [allGaps, allWeights, allHolds] = [sum(gaps), sum(beats.map(({ weight }) => weight)), sum(beats.map(({ hold }) => hold))];
  const free = seconds - OPENING - ENDING - allHolds;
  const clockShare = allGaps > 0 ? CLOCK_SHARE : 0;

  const knots: Knot[] = [{ second: 0, at: (beats[0]?.at ?? 0) - EARLY }];
  let second = OPENING;
  beats.forEach(({ at, weight, hold }, i) => {
    const byClock = allGaps > 0 ? gaps[i]! / allGaps : 0;
    second += free * (clockShare * byClock + (1 - clockShare) * (weight / allWeights));
    knots.push({ second, at });
    second += hold;
  });
  return knots;
}

function lengthOf(beats: readonly Beat[]): number {
  const wanted = OPENING + ENDING + sum(beats.map(({ weight, hold }) => weight * SECONDS_PER_WEIGHT + hold));
  return Math.min(REPLAY_SECONDS, Math.ceil(wanted));
}

/** Cuántos de una lista ordenada ya pasaron. */
function countUntil(times: readonly number[], at: number): number {
  let [from, to] = [0, times.length];
  while (from < to) {
    const middle = (from + to) >> 1;
    if (times[middle]! <= at) from = middle + 1;
    else to = middle;
  }
  return from;
}

const happened = (moment: number | null, at: number): boolean => moment !== null && moment <= at;

/** El auspicio cuando había contado a menos gente. Con un anticipo mayor que lo ganado, lo pagado no cambia. */
function sponsorWhen(final: WorldSponsor, counted: number): WorldSponsor {
  const paidAhead = final.paid > final.perPerson * final.counted;
  const paid = paidAhead ? final.paid : final.perPerson * counted;
  return { ...final, counted, paid, returned: final.deposited - paid, closed: false };
}

/** Los votos no tienen hora, y no se inventa ni se cuenta: salen todos juntos, con el resultado. */
function voteWhen(final: WorldVote, log: DayLog, at: number): WorldVote {
  if (happened(log.voteClosed, at)) return final;
  return { status: happened(log.voteOpened, at) ? "open" : "ready", voted: 0, results: null };
}

const servedWhen = (log: DayLog, at: number): Served[] => log.served.map(({ at: times, ...benefit }) => ({ ...benefit, delivered: countUntil(times, at) }));

/** Los totales a una hora del día. */
function frameWhen(log: DayLog, at: number): ReplayFrame {
  const { final } = log;
  const served = servedWhen(log, at);
  const locked = happened(log.raffleLocked, at);
  const world: WorldState = {
    registered: final.registered,
    entered: countUntil(log.entered, at),
    handed: handedOut(served),
    stamps: countUntil(log.stamps, at),
    sponsor: final.sponsor && sponsorWhen(final.sponsor, Math.min(countUntil(log.counted, at), final.sponsor.counted)),
    vote: final.vote && voteWhen(final.vote, log, at),
    raffle: final.raffle && {
      eligible: locked ? final.raffle.eligible : countUntil(log.raffled, at),
      frozen: locked,
      winner: happened(log.raffleDrawn, at) ? final.raffle.winner : null,
    },
    ended: false,
  };
  return { world, served };
}

/** Prepara un día para repetirlo. */
export function replayOf(log: DayLog): Replay {
  const beats = beatsOf(log);
  const seconds = lengthOf(beats);
  const knots = pace(beats, seconds);
  const last = knots.at(-1)!;
  const end: ReplayFrame = { world: log.final, served: servedWhen(log, Infinity) };

  const marks = knots.map(({ second }) => second);
  const timeAt = (second: number): number => {
    const next = countUntil(marks, Math.max(0, second));
    const [before, after] = [knots[next - 1]!, knots[next]];
    if (!after) return last.at;
    return before.at + ((second - before.second) / (after.second - before.second)) * (after.at - before.at);
  };
  const secondOf = (at: number): number => knots.find((knot) => knot.at >= at)?.second ?? last.second;

  const firstMeal = Math.min(...log.served.filter((benefit) => tableOf(benefit) === "food").flatMap(({ at }) => at));
  const found: [MomentId, number | null | undefined][] = [
    ["doors", log.entered[0]],
    ["food", Number.isFinite(firstMeal) ? firstMeal : null],
    ["vote", log.voteOpened],
    ["raffle", log.raffleLocked ?? log.raffleDrawn],
    ["end", log.ended],
  ];
  const moments = found.flatMap(([id, at]) => (at === null || at === undefined ? [] : [{ id, second: secondOf(at) }]));

  return {
    seconds,
    at: (second) => (second >= last.second ? end : frameWhen(log, timeAt(second))),
    clockAt: (second) => Date.parse(log.startedAt) + timeAt(second) * 1000,
    moments: moments.sort((a, b) => a.second - b.second),
  };
}
