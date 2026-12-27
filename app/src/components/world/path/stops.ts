// El camino de una credencial por la isla de su evento: qué lugares le tocan, cómo está en cada uno y cuál la espera. Acá
// no se dibuja ni se pregunta nada: entra lo que la credencial ya sabe y sale el camino, en orden. Se prueba solo, en
// tests/mundo-camino.test.mjs.
import type { CredentialBenefit } from "../../../server/evento/credencial.ts";
import type { OptionalPlaceId, PlaceId, WorldLook } from "../../../world/types.ts";

/** Los lugares por los que puede pasar quien asiste, como viene el día. El escenario es de quien ayuda; la fuente, de quien auspicia. */
export const STOP_IDS = ["gate", "food", "coffee", "shirts", "booths", "teams", "vote", "raffle"] as const satisfies readonly PlaceId[];
export type StopId = (typeof STOP_IDS)[number];

// ---------- Lo que entra ----------

/** Cómo va la votación para esta persona. */
export interface VoteNow {
  /** "waiting": el evento la tiene y no se abrió. "elsewhere": se anotó desde otro celular, y su voto solo puede salir de ese. */
  progress: "waiting" | "open" | "voted" | "elsewhere" | "closed";
  /** La que puede votar ahora. */
  ballotId?: string;
}

/** Lo que el camino necesita además de los canjes. Lo da el servidor (server/evento/camino.ts) y viaja con la credencial. */
export interface PassPathData {
  look: WorldLook;
  /** Lo que hay en la isla del evento, le toque o no. Falta en las copias que un celular guardó antes. */
  places?: readonly OptionalPlaceId[];
  /** Los sellos de la ruta de stands. Null si el evento no tiene. */
  booths: { visited: number; goal: number } | null;
  /** El nombre de su equipo, si ya tiene uno. Null si esta credencial no arma equipo. */
  team: { name: string | null } | null;
  /** Null si el evento no tiene votación. */
  vote: VoteNow | null;
  /** El evento ya pasó: el camino queda de recuerdo, y no espera nada más. */
  isOver: boolean;
}

/** Las tarjetas de la credencial que saben algo del camino, por el dato que cuentan (card-news.ts). */
export type CardTopic = "booths" | "team" | "vote";

/** Lo que una credencial sabe de su día. */
export interface PassDay extends Omit<PassPathData, "look" | "places"> {
  checkedIn: boolean;
  /** Su visita contó para el auspicio. */
  isCounted: boolean;
  benefits: readonly CredentialBenefit[];
  /** Las que están en esta misma pantalla: a esas se puede ir. En la copia para usar sin señal no hay ninguna. */
  cards: readonly CardTopic[];
}

// ---------- Lo que sale ----------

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
  /** Cuántas cosas le tocan ahí. Es 0 donde no hay nada para hacer: un sorteo sin sortear, una votación que ya cerró. */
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

// ---------- Qué hay para hacer en cada lugar ----------

/** Cuánto ya usó, de cuánto, y si puede ahora. */
type Tally = Pick<Stop, "used" | "total"> & { isOpen: boolean };
type Rule = (day: PassDay, benefits: readonly CredentialBenefit[]) => Tally | null;

const countRedeemed = (benefits: readonly CredentialBenefit[]): number => benefits.filter(({ redeemed }) => redeemed).length;

const table: Rule = ({ checkedIn }, benefits) => (benefits.length > 0 ? { used: countRedeemed(benefits), total: benefits.length, isOpen: checkedIn } : null);

/** Con null, a esa credencial no le toca ese lugar. */
const RULES: Record<StopId, Rule> = {
  gate: ({ checkedIn }) => ({ used: Number(checkedIn), total: 1, isOpen: true }),
  food: table,
  coffee: table,
  shirts: table,
  // El premio de completar la ruta se busca después de los sellos.
  booths: ({ checkedIn, booths }, prizes) =>
    booths && { used: Math.min(booths.visited, booths.goal) + countRedeemed(prizes), total: booths.goal + prizes.length, isOpen: checkedIn },
  // El equipo se arma desde la credencial, y se puede antes de entrar.
  teams: ({ team }, prizes) => team && { used: Number(team.name !== null) + countRedeemed(prizes), total: 1 + prizes.length, isOpen: true },
  // Vota quien entró. Si cerró sin su voto, o lo tiene que mandar otro celular, acá ya no hay nada que hacer.
  vote: ({ checkedIn, vote }) => {
    if (!vote) return null;
    if (vote.progress === "closed" || vote.progress === "elsewhere") return { used: 0, total: 0, isOpen: false };
    return { used: Number(vote.progress === "voted"), total: 1, isOpen: checkedIn && vote.progress === "open" };
  },
  // El sorteo es entre quienes entraron: estar adentro ya es participar. Con un premio ganado, falta ir a buscarlo.
  raffle: ({ checkedIn }, prizes) => {
    if (prizes.length === 0) return null;
    const won = prizes.filter(({ inDraw }) => !inDraw);
    return { used: countRedeemed(won), total: won.length, isOpen: checkedIn || won.length > 0 };
  },
};

function stateOf({ used, total, isOpen }: Tally): StopState {
  if (total === 0) return isOpen ? "joined" : "idle";
  if (used >= total) return "done";
  if (used > 0) return "started";
  return isOpen ? "ready" : "idle";
}

/** Las copias que un celular guardó antes de que hubiera camino no dicen dónde se entrega cada cosa. */
const PLACE_OF_KIND: Partial<Record<CredentialBenefit["kind"], StopId>> = { lunch: "food", merch: "shirts", prize: "raffle" };

const placeOf = ({ place, kind }: CredentialBenefit): PlaceId | null => (place === undefined ? (PLACE_OF_KIND[kind] ?? null) : place);

function stopAt(id: StopId, day: PassDay): Stop | null {
  const benefits = day.benefits.filter((benefit) => placeOf(benefit) === id);
  const tally = RULES[id](day, benefits);
  if (!tally) return null;
  const { used, total } = tally;
  return { id, state: stateOf({ used, total, isOpen: tally.isOpen && !day.isOver }), used, total, benefits };
}

// ---------- El camino ----------

const isWalked = ({ state }: Stop): boolean => state === "done" || state === "started";

/** Lo que pasa en este momento va antes que lo que sigue en el día: un premio que salió, una votación abierta. */
const HAPPENING_NOW: readonly StopId[] = ["raffle", "vote"];

function nextOf(stops: readonly Stop[], { isOver }: PassDay): StopId | null {
  if (isOver) return null;
  const ready = stops.filter(({ state }) => state === "ready").map(({ id }) => id);
  const now = HAPPENING_NOW.find((id) => ready.includes(id));
  return now ?? ready[0] ?? stops.find(({ state }) => state === "started")?.id ?? null;
}

export function pathOf(day: PassDay): Path {
  const stops = STOP_IDS.map((id) => stopAt(id, day)).filter((stop) => stop !== null);
  const walked = stops.filter(isWalked);
  return { stops: [...walked, ...stops.filter((stop) => !isWalked(stop))], walked: walked.length, next: nextOf(stops, day) };
}

/** Cuántos lugares visitó, de los que tienen algo para hacer. */
export function pathProgress({ stops }: Path): { visited: number; total: number } {
  const withSomething = stops.filter(({ total }) => total > 0);
  return { visited: withSomething.filter(isWalked).length, total: withSomething.length };
}
