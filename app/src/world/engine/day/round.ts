// La ronda de la última cuenta: dónde se para cada quien alrededor de la brújula. Las dos primeras personas que llegaron esperan adelante y
// en el medio, hombro con hombro, con el número justo atrás. Las demás, de a dos a los costados: al lado no, porque les sacarían el lugar, y
// justo atrás tampoco, porque no se las vería.
import type { ShowView } from "../../midnight-show.ts";
import { polar, radians, type Point } from "../kit/math.ts";

/** A cuánto del centro va cada fila, y cuánta gente entra en una. Con más que esto en total, el resto se queda donde está. */
const ROWS = [4.15, 3.5, 2.8];
const PER_ROW = 34;
export const ROUND_LIMIT = ROWS.length * PER_ROW;
/** Quienes van adelante. La cámara va apenas corrida del medio, y ellos con ella. */
const FRONT = { people: 2, x: 0.15 };
/** De qué ángulo a qué ángulo se paran los demás, de cada lado. Más atrás, los dos de adelante los taparían. */
const SIDE = { from: radians(41), to: radians(137) };
/** Hasta cuántas personas hay lugar para ir de a dos. */
const COZY = 26;
/** Lo que separa a dos que están hombro con hombro. */
const SHOULDER_TO_SHOULDER = 0.6;

export interface Seat extends Point {
  /** Qué lugar de la lista tiene al lado, o null si no tiene a nadie. */
  beside: number | null;
  /** Está dicho al centímetro. Con mucha gente es solo un rumbo: cada quien toma el hueco libre que quede más cerca. */
  isExact: boolean;
}

/** Los primeros lugares son los de adelante, y los demás dan la vuelta desde ahí. */
export function roundOf(people: number): Seat[] {
  const front = Math.min(FRONT.people, people);
  const others = Math.min(people, ROUND_LIMIT) - front;
  const first = together({ x: FRONT.x, z: ROWS[0]! }, front, 0);
  if (others > COZY) {
    const rows = Math.ceil(others / PER_ROW);
    const crowded = Array.from({ length: others }, (_, i) => ({ ...polar(towards((i + 0.5) / others), ROWS[i % rows]!), beside: null, isExact: false }));
    return [...first, ...crowded];
  }
  const groups = Math.ceil(others / 2);
  const around = Array.from({ length: groups }, (_, i) =>
    together(polar(towards((i + 0.5) / groups), ROWS[0]!), Math.min(2, others - i * 2), front + i * 2),
  );
  return [...first, ...around.flat()];
}

/** Qué se hace con la ronda: van caminando, ya están todos en su lugar, o volvió la noche de siempre. Null es que sigue como está. */
export type RoundCall = "walk" | "atOnce" | "scatter" | null;

/**
 * La ronda se arma cuando empieza la cuenta. A oscuras, en el corte a la foto de grupo, o si por lo que sea nadie lo ve (`isUnseen`), se acomoda
 * de una, con quien llegó después. `before` es lo que se venía mirando.
 */
export function roundCall(before: ShowView | null, view: ShowView | null, isUnseen: boolean): RoundCall {
  if (view === null || view === "night") return "scatter";
  const isDark = before === "plaza" && view === "sky";
  const isPhoto = before !== "people" && view === "people";
  if (isUnseen || isDark || isPhoto) return "atOnce";
  return isUsual(before) ? "walk" : null;
}

/** Todavía no empezó la cuenta, o ya terminó todo. */
export const isUsual = (view: ShowView | null): boolean => view === null || view === "night";

/** De 0 a 1 se va por un costado hasta el fondo, y se vuelve por el otro. */
function towards(share: number): number {
  const along = SIDE.from + (share < 0.5 ? share : 1 - share) * 2 * (SIDE.to - SIDE.from);
  return share < 0.5 ? along : -along;
}

/** Dos al lado, mirando los dos para el fondo: así se los ve juntos desde la puerta. `from` es el lugar del primero en la lista. */
const together = ({ x, z }: Point, people: number, from: number): Seat[] =>
  Array.from({ length: people }, (_, i) => ({
    x: x + (i - (people - 1) / 2) * SHOULDER_TO_SHOULDER,
    z,
    beside: people === 2 ? from + 1 - i : null,
    isExact: true,
  }));
