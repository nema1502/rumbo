// Por dónde camina la gente. No busca caminos: la isla tiene una ronda en el medio y un sendero a cada lugar, así que
// alcanza con ir hasta la ronda, dar la vuelta y salir por el otro sendero.
import { angleOf, distance, polar, turnBetween, type Point } from "../kit/math.ts";
import { RIM_RADIUS, RING_ROAD } from "../layout.ts";

/** Cada cuánto ángulo se pone un punto en la ronda: más separados, cortarían por el medio de la plaza. */
const ROAD_STEP = 0.36;
/** Más cerca que esto, va derecho. */
const NEARBY = 2.2;

export function wayAcross(from: Point, to: Point, lane: number): Point[] {
  const start = angleOf(from);
  const turn = turnBetween(start, angleOf(to));
  const outside = Math.hypot(from.x, from.z);
  const samePath = Math.abs(turn) < 0.3 && outside > 3;
  if (samePath || distance(from, to) < NEARBY) return [to];

  const road = RING_ROAD - 0.45 + lane * 0.9;
  const steps = Math.max(1, Math.ceil(Math.abs(turn) / ROAD_STEP));
  const around = Array.from({ length: steps }, (_, i) => polar(start + (turn * (i + 1)) / steps, road));
  return [
    ...(outside > road + 0.6 ? [polar(start, road + 0.5)] : []),
    ...around,
    ...(Math.hypot(to.x, to.z) > road + 0.6 ? [polar(start + turn, road + 1)] : []),
    to,
  ];
}

/** Del aro a la puerta: primero por el aro, hasta el puente, y después derecho. `aside` es por qué lado del puente va. */
export function wayIn(seatAngle: number, aside: number): Point[] {
  const turn = turnBetween(seatAngle, 0);
  const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.15));
  const alongRim = Array.from({ length: steps - 1 }, (_, i) => polar(seatAngle + (turn * (i + 1)) / steps, RIM_RADIUS));
  return [...alongRim, { x: aside * 0.8, z: 18.7 }, { x: aside, z: 14 }, { x: aside, z: 9.7 }];
}
