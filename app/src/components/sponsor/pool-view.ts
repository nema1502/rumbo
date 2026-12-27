// Lo que cuenta la página de un auspicio (/pozo/<contrato>/<número>), decidido aparte de cómo se ve: en qué estado está, qué hay
// que avisar antes de creerle, y a cuánta gente se dibuja. Los números son los que leyó la red (server/pozo.ts).
import type { PoolView } from "../../server/pozo.ts";
import { stationCodesExpireAt } from "../../lib/station-code.ts";
import { MOST_DRAWN, figuresFor, type Figures } from "./crowd-seats.ts";

/** open: cuenta y paga. full: llegó a su tope. due: pasó la fecha y falta que alguien lo cierre. closed: lo que sobró ya volvió. */
export type PoolState = "open" | "full" | "due" | "closed";

export function poolState({ closed, closesAt, people, maxPeople }: Pick<PoolView, "closed" | "closesAt" | "people" | "maxPeople">, now: number): PoolState {
  if (closed) return "closed";
  if (Date.parse(closesAt) < now) return "due";
  return people >= maxPeople ? "full" : "open";
}

// ---------- Lo que hay que decir antes de que alguien le crea ----------

/** unknown: ese contrato no lo publicó Rumbo. otherMoney: su moneda no es la de Circle. moved: el evento termina después. */
export type PoolWarning = "unknown" | "otherMoney" | "moved";

interface WarningFacts {
  /** Si Rumbo publicó el contrato, o lo creó este servidor. */
  known: boolean;
  /** El evento, si el auspicio lo abrió este servidor. */
  event: { startsAt: string; endsAt: string | null } | null;
}

export function poolWarnings(pool: Pick<PoolView, "circle" | "closed" | "closesAt">, { known, event }: WarningFacts): PoolWarning[] {
  // La fecha hasta la que cuenta quedó fija al publicar. Si el evento se corrió para después, quien llega más tarde no cuenta.
  const isShort = event !== null && !pool.closed && stationCodesExpireAt(event) > Date.parse(pool.closesAt) + 60_000;
  return [...(known ? [] : (["unknown"] as const)), ...(pool.circle ? [] : (["otherMoney"] as const)), ...(isShort ? (["moved"] as const) : [])];
}

/** De dónde salió la gente: la hizo un guion, repite con otros nombres un evento que ya pasó, es de muestra y cualquiera la prueba, o es
 *  la de un evento. */
export type PoolCrowd = "scripted" | "replay" | "sample" | "event";
/** A esta gente la hizo un programa, y hay que decirlo. */
export const isMadeUp = (crowd: PoolCrowd): boolean => crowd === "scripted" || crowd === "replay";

/**
 * Quién leyó a la gente, porque de eso depende cuánto se le puede creer. A los que abre este servidor los paga una cuenta de
 * prueba que guarda Rumbo: ahí los celulares los autoriza quien organiza, o nadie en el evento de muestra.
 */
export type WhoCounted = "sponsor" | "organizer" | "test" | "sample";

export function whoCounted(countedBy: PoolView["countedBy"], own: { autoAuthorize: boolean } | null): WhoCounted {
  if (!own) return countedBy;
  return own.autoAuthorize ? "sample" : "test";
}

// ---------- La gente y sus monedas ----------

export interface DrawnCrowd extends Figures {
  /** De esas personas, a cuántas todavía se les está pagando: las últimas. */
  paying: number;
}

/** still: ahí está. paying: ya es de alguien y se está pagando. leaves: el auspicio cerró recién, y se va. back: ya había vuelto. */
export type CoinState = "still" | "paying" | "leaves" | "back";

/** En qué está la moneda de cada lugar. `wasClosed`: si el auspicio ya estaba cerrado cuando se abrió la página. */
export function coinState(place: number, { people, paying }: Pick<DrawnCrowd, "people" | "paying">, { isClosed, wasClosed }: { isClosed: boolean; wasClosed: boolean }): CoinState {
  if (place < people) return place >= people - paying ? "paying" : "still";
  if (!isClosed) return "still";
  return wasClosed ? "back" : "leaves";
}

/** Los tamaños de la foto cuando la plata alcanza para más gente de la que entra. De a saltos: así nadie cambia de lugar cada vez que entra alguien. */
const PHOTO_SIZES = [100, 150, MOST_DRAWN];
/** Hasta dónde se llena una foto antes de pasar a la que sigue: siempre se ven monedas que esperan a alguien. */
const FULL_ENOUGH = 0.8;

/**
 * A cuánta gente se dibuja. Mientras entren en la foto, una figura por persona: lo que se recorta son las monedas que todavía
 * esperan, y cuánta plata es lo dice el número de abajo. Recién con más gente que esa, cada figura vale por varias.
 */
function figuresOf(people: number, maxPeople: number): Figures {
  const places = maxPeople > MOST_DRAWN ? PHOTO_SIZES.find((size) => people <= size * FULL_ENOUGH) : undefined;
  return places ? { places, people, each: 1 } : figuresFor(people, maxPeople);
}

export function drawnCrowd({ people, maxPeople, perPerson, pending }: Pick<PoolView, "people" | "maxPeople" | "perPerson" | "pending">): DrawnCrowd {
  const drawn = figuresOf(people, maxPeople);
  const unpaid = perPerson > 0 ? Math.ceil(pending / perPerson / drawn.each) : 0;
  return { ...drawn, paying: Math.min(drawn.people, unpaid) };
}
