// La ronda de la última cuenta: dónde se para cada quien alrededor de la brújula. Las dos primeras personas que llegaron esperan adelante y
// en el medio, hombro con hombro, con el número justo atrás. Las demás, de a dos en el arco que queda.
import { polar, radians, TAU, type Point } from "../kit/math.ts";

/** A cuánto del centro va cada fila, y cuánta gente entra en una. */
const ROWS = [4.15, 3.5, 2.8];
const PER_ROW = 34;
export const ROUND_LIMIT = ROWS.length * PER_ROW;
/** Quienes van adelante, y cuánto arco les queda libre de cada lado. La cámara va apenas corrida del medio, y ellos con ella. */
const FRONT = { people: 2, x: 0.15, clear: radians(41) };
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
  const arc = TAU - 2 * FRONT.clear;
  const towards = (share: number): number => FRONT.clear + share * arc;
  const first = together({ x: FRONT.x, z: ROWS[0]! }, front, 0);
  if (others > PER_ROW) {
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

/** Dos al lado, mirando los dos para el fondo: así se los ve juntos desde la puerta. `from` es el lugar del primero en la lista. */
const together = ({ x, z }: Point, people: number, from: number): Seat[] =>
  Array.from({ length: people }, (_, i) => ({
    x: x + (i - (people - 1) / 2) * SHOULDER_TO_SHOULDER,
    z,
    beside: people === 2 ? from + 1 - i : null,
    isExact: true,
  }));
