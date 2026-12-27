// El camino de una credencial por la isla de su evento: qué lugares le tocan, cómo está en cada uno y cuál la espera. Acá
// no se dibuja ni se pregunta nada: entra lo que la credencial ya sabe y sale el camino, en orden. Se prueba solo, en
// tests/mundo-camino.test.mjs.
import type { CredentialBenefit } from "../../../server/evento/credencial.ts";
import type { PassTeamState } from "../../../server/evento/equipo.ts";
import type { PassRoute } from "../../../server/stands.ts";
import type { PlaceId, WorldLook } from "../../../world/types.ts";

/** Los lugares por los que puede pasar quien asiste, como viene el día. El escenario es de quien ayuda, y la fuente, de quien auspicia. */
export const STOP_IDS = ["gate", "food", "coffee", "shirts", "booths", "teams", "vote", "raffle"] as const satisfies readonly PlaceId[];
export type StopId = (typeof STOP_IDS)[number];

/** Cómo va la votación para esta persona. */
export interface VoteNow {
  /** "waiting": el evento la tiene y no se abrió. "elsewhere": se anotó desde otro celular, y su voto solo puede salir de ese. */
  progress: "waiting" | "open" | "voted" | "elsewhere" | "closed";
  /** La que puede votar ahora. */
  ballotId?: string;
}

/** Lo que una credencial sabe de su día. */
export interface PassDay {
  checkedIn: boolean;
  benefits: readonly CredentialBenefit[];
  /** Los sellos de la ruta de stands. Null si el evento no tiene. */
  booths: { visited: number; goal: number } | null;
  /** El nombre de su equipo, si ya tiene uno. Null si esta credencial no arma equipo. */
  team: { name: string | null } | null;
  /** Null si el evento no tiene votación. */
  vote: VoteNow | null;
}

/** Lo que hace falta además de los canjes: lo da el servidor (server/evento/camino.ts) y viaja con la credencial. */
export interface PassPathData extends Pick<PassDay, "booths" | "team" | "vote"> {
  look: WorldLook;
}

/**
 * Cómo está una parada:
 * - done: ya usó todo lo que le tocaba ahí.
 * - started: usó algo y le queda más, como el almuerzo del segundo día.
 * - ready: la está esperando.
 * - idle: por ahora no hay nada que hacer ahí, porque todavía no entró o porque eso no abrió.
 * - joined: participa sin hacer nada más. Es el sorteo, para quien ya entró.
 */
export type StopState = "done" | "started" | "ready" | "idle" | "joined";

export interface Stop {
  id: StopId;
  state: StopState;
  used: number;
  /** Cuántas cosas le tocan ahí. Es 0 donde no depende de ella: un sorteo sin sortear, una votación que ya cerró. */
  total: number;
  /** Lo que se entrega ahí, para contarlo cuando se toca la parada. */
  benefits: readonly CredentialBenefit[];
}

export interface Path {
  /** En el orden del sendero: primero lo que ya visitó y después lo que le falta. */
  stops: Stop[];
  /** Hasta qué parada llega lo pintado. */
  walked: number;
  next: StopId | null;
}

/** Las copias guardadas en el celular antes de que hubiera camino no dicen dónde se entrega cada cosa. */
const PLACE_OF_KIND: Partial<Record<CredentialBenefit["kind"], StopId>> = { lunch: "food", merch: "shirts", prize: "raffle" };

const placeOf = ({ place, kind }: CredentialBenefit): PlaceId | null => (place === undefined ? (PLACE_OF_KIND[kind] ?? null) : place);

function stopWith(id: StopId, used: number, total: number, isOpen: boolean, benefits: Stop["benefits"]): Stop {
  const state = used >= total ? "done" : used > 0 ? "started" : isOpen ? "ready" : "idle";
  return { id, state, used, total, benefits };
}

/** El sorteo es entre quienes entraron: estar adentro ya es participar. Con un premio ganado, falta ir a buscarlo. */
function raffleStop({ checkedIn }: PassDay, prizes: Stop["benefits"]): Stop | null {
  if (prizes.length === 0) return null;
  const won = prizes.filter((prize) => !prize.inDraw);
  if (won.length > 0) return stopWith("raffle", countRedeemed(won), won.length, true, won);
  return { id: "raffle", state: checkedIn ? "joined" : "idle", used: 0, total: 0, benefits: prizes };
}

/** Vota quien entró, mientras está abierta. Si cerró sin su voto, o lo tiene que mandar otro celular, acá no hay nada que hacer. */
function voteStop({ checkedIn, vote }: PassDay): Stop | null {
  if (!vote) return null;
  const { progress } = vote;
  if (progress === "closed" || progress === "elsewhere") return { id: "vote", state: "idle", used: 0, total: 0, benefits: [] };
  return stopWith("vote", progress === "voted" ? 1 : 0, 1, checkedIn && progress === "open", []);
}

const countRedeemed = (benefits: Stop["benefits"]): number => benefits.filter((benefit) => benefit.redeemed).length;

function stopAt(id: StopId, day: PassDay): Stop | null {
  const { checkedIn, booths, team } = day;
  const benefits = day.benefits.filter((benefit) => placeOf(benefit) === id);
  const redeemed = countRedeemed(benefits);
  if (id === "gate") return stopWith(id, checkedIn ? 1 : 0, 1, true, []);
  if (id === "raffle") return raffleStop(day, benefits);
  if (id === "vote") return voteStop(day);
  // El premio de completar la ruta, o el del equipo que ganó, se suma a lo que hay para hacer en su lugar.
  if (id === "booths") return booths && stopWith(id, Math.min(booths.visited, booths.goal) + redeemed, booths.goal + benefits.length, checkedIn, benefits);
  // El equipo se arma desde la credencial, y se puede antes de entrar.
  if (id === "teams") return team && stopWith(id, (team.name ? 1 : 0) + redeemed, 1 + benefits.length, true, benefits);
  return benefits.length > 0 ? stopWith(id, redeemed, benefits.length, checkedIn, benefits) : null;
}

const isWalked = ({ state }: Stop): boolean => state === "done" || state === "started";

/** Lo que pasa en este momento va antes que lo que sigue en el día: un premio que salió, una votación abierta. */
const HAPPENING_NOW: readonly StopId[] = ["raffle", "vote"];

function nextOf(stops: readonly Stop[]): StopId | null {
  const ready = stops.filter(({ state }) => state === "ready").map(({ id }) => id);
  const now = HAPPENING_NOW.find((id) => ready.includes(id));
  return now ?? ready[0] ?? stops.find(({ state }) => state === "started")?.id ?? null;
}

export function pathOf(day: PassDay): Path {
  const stops = STOP_IDS.map((id) => stopAt(id, day)).filter((stop) => stop !== null);
  const walked = stops.filter(isWalked);
  return { stops: [...walked, ...stops.filter((stop) => !isWalked(stop))], walked: walked.length, next: nextOf(stops) };
}

/** Cuántos lugares visitó, de los que dependen de ella. */
export function pathProgress({ stops }: Path): { visited: number; total: number } {
  const hers = stops.filter(({ total }) => total > 0);
  return { visited: hers.filter(isWalked).length, total: hers.length };
}

// ---------- Lo que dicen las otras tarjetas de la credencial ----------

export const boothsOf = ({ visited, target, total }: Pick<PassRoute, "visited" | "target" | "total">): PassDay["booths"] => ({ visited, goal: target ?? total });

export const teamOf = ({ allowed, team }: PassTeamState): PassDay["team"] => (allowed ? { name: team?.name ?? null } : null);

/**
 * La votación, entre todas las del evento. `hasVoted` y `isSettled` los sabe solo este navegador: en cuáles votó, y en
 * cuáles ya no hay nada que hacer desde acá.
 */
export function voteOf(ballots: readonly { id: string; status: "open" | "closed" }[], hasVoted: (id: string) => boolean, isSettled: (id: string) => boolean): VoteNow | undefined {
  const open = ballots.filter(({ status }) => status === "open");
  const pending = open.find(({ id }) => !hasVoted(id) && !isSettled(id));
  if (pending) return { progress: "open", ballotId: pending.id };
  if (open.some(({ id }) => !hasVoted(id))) return { progress: "elsewhere" };
  if (ballots.some(({ id }) => hasVoted(id))) return { progress: "voted" };
  return ballots.length > 0 ? { progress: "closed" } : undefined;
}
