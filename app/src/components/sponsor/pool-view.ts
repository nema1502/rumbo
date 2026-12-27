// Lo que cuenta la página de un auspicio (/pozo/<contrato>/<número>), decidido aparte de cómo se ve: en qué estado está, qué hay
// que avisar antes de creerle, y a cuánta gente se dibuja. Los números son los que leyó la red (server/pozo.ts).
import type { PoolView } from "../../server/pozo.ts";
import { stationCodesExpireAt } from "../../lib/station-code.ts";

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

/** De dónde salió la gente: la hizo un guion, es un evento de muestra que cualquiera prueba, o es la de un evento. */
export type PoolCrowd = "scripted" | "sample" | "event";

/**
 * Quién leyó a la gente, porque de eso depende cuánto se le puede creer. A los que abre este servidor los paga una cuenta de
 * prueba que guarda Rumbo: ahí los celulares los autoriza quien organiza, o nadie en el evento de muestra.
 */
export type WhoCounted = "sponsor" | "organizer" | "test" | "sample";

export function whoCounted(countedBy: PoolView["countedBy"], own: { autoAuthorize: boolean } | null): WhoCounted {
  if (!own) return countedBy;
  return own.autoAuthorize ? "sample" : "test";
}

// ---------- A cuánta gente se dibuja ----------

/** Con más lugares que estos, cada figura vale por varias personas: más chicas ya no se ven como gente, y al celular le cuesta pintarlas. */
export const MOST_DRAWN = 200;

export interface DrawnCrowd {
  places: number;
  people: number;
  /** De esas, a cuántas todavía se les está pagando: las últimas. */
  paying: number;
  /** Cuántas personas vale cada figura. Casi siempre, una. */
  each: number;
}

/** still: ahí está. paying: ya es de alguien y se está pagando. leaves: el auspicio cerró recién, y se va. back: ya había vuelto. */
export type CoinState = "still" | "paying" | "leaves" | "back";

/** En qué está la moneda de cada lugar. `wasClosed`: si el auspicio ya estaba cerrado cuando se abrió la página. */
export function coinState(place: number, { people, paying }: Pick<DrawnCrowd, "people" | "paying">, { isClosed, wasClosed }: { isClosed: boolean; wasClosed: boolean }): CoinState {
  if (place < people) return place >= people - paying ? "paying" : "still";
  if (!isClosed) return "still";
  return wasClosed ? "back" : "leaves";
}

export function drawnCrowd({ people, maxPeople, perPerson, pending }: Pick<PoolView, "people" | "maxPeople" | "perPerson" | "pending">): DrawnCrowd {
  const each = Math.max(1, Math.ceil(maxPeople / MOST_DRAWN));
  const places = Math.max(1, Math.ceil(maxPeople / each));
  // Redondeado, pero sin mentir en las puntas: si vino alguien se ve a alguien, y si queda un lugar se ve libre.
  const near = Math.min(places - 1, Math.max(1, Math.round(people / each)));
  const drawn = people <= 0 ? 0 : people >= maxPeople ? places : near;
  const unpaid = perPerson > 0 ? Math.ceil(pending / perPerson / each) : 0;
  return { places, people: drawn, paying: Math.min(drawn, unpaid), each };
}
