// Dónde se puede quedar parada la gente adentro: en tierra firme, sin tapar una mesa ni la entrada, y sin pisarse.
import { distance, polar, TAU, type Point } from "../kit/math.ts";
import { between, pick } from "../kit/random.ts";
import type { Person } from "./person.ts";

export interface Spot extends Point {
  taken: Person | null;
}

/** El ángulo que usan los girasoles: reparte puntos parejos en un círculo sin que se vean filas. */
const GOLDEN_ANGLE = 2.39996;
const CANDIDATES = 3400;
const REACH = 13;
/** El medio de la plaza queda para la fuente o el eje de la brújula. */
const CENTER = 1.2;
const APART = 0.64;

export function findSpots(isFree: (point: Point) => boolean): Spot[] {
  const spots: Spot[] = [];
  for (let i = 0; i < CANDIDATES; i++) {
    const point = polar(i * GOLDEN_ANGLE, Math.sqrt(i / CANDIDATES) * REACH);
    if (Math.hypot(point.x, point.z) < CENTER || atEntrance(point) || !isFree(point)) continue;
    if (spots.some((spot) => Math.hypot(spot.x - point.x, spot.z - point.z) < APART)) continue;
    spots.push({ ...point, taken: null });
  }
  return spots;
}

/** El camino de la puerta a la plaza queda libre para quien llega. */
const atEntrance = ({ x, z }: Point): boolean => Math.abs(x) < 1 && z > 3.6;

export class Spots {
  private spots: Spot[] = [];

  /** Cambió la isla: se buscan de nuevo. Quien ya estaba parado se queda donde está. */
  survey(isFree: (point: Point) => boolean): void {
    this.spots = findSpots(isFree);
  }

  leave(person: Person): void {
    for (const spot of this.spots) if (spot.taken === person) spot.taken = null;
  }

  /** El lugar libre que queda más cerca de ese punto. */
  takeNear(person: Person, point: Point): Point {
    this.leave(person);
    const free = this.spots.filter((spot) => !spot.taken);
    if (free.length === 0) return point;
    const spot = free.reduce((best, other) => (distance(other, point) < distance(best, point) ? other : best));
    spot.taken = person;
    return { x: spot.x, z: spot.z };
  }

  /** Le da un lugar libre: casi siempre alguno cercano, y a veces cualquiera, para que no se amontonen. */
  take(person: Person): Point {
    this.leave(person);
    const free = this.spots.filter((spot) => !spot.taken);
    // Con la isla llena, se acomoda en cualquier parte de la plaza.
    if (free.length === 0) return polar(between(0, TAU), between(2.4, 5));
    // El más cercano de unos pocos, y no de todos: si no, quienes entran seguidos se paran en fila.
    const tries = Math.random() < 0.6 ? 12 : 1;
    const some = Array.from({ length: tries }, () => pick(free) ?? free[0]!);
    const spot = some.reduce((best, other) => (distance(other, person) < distance(best, person) ? other : best));
    spot.taken = person;
    return { x: spot.x, z: spot.z };
  }
}
