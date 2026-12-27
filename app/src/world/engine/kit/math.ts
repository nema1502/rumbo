// Las cuentas chicas del motor. Los ángulos van en radianes y cuentan desde el frente de la isla: el cero apunta a quien
// mira la pantalla y crecen hacia la derecha, como en places.ts.

export const TAU = Math.PI * 2;

/** Un punto del piso. La altura la pone el terreno. */
export interface Point {
  x: number;
  z: number;
}

/** Un punto en el aire. */
export interface Point3 extends Point {
  y: number;
}

export const radians = (degrees: number): number => (degrees * Math.PI) / 180;
export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
export const lerp = (from: number, to: number, amount: number): number => from + (to - from) * amount;

/** De 0 a 1 entre dos valores, sin esquinas al empezar ni al terminar. */
export function smoothstep(from: number, to: number, value: number): number {
  const k = clamp((value - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
}

/** Qué parte del camino a la meta se avanza en este cuadro. Da lo mismo a 30 que a 144 cuadros por segundo. */
export const approach = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** Cuánto hay que girar para ir de un ángulo a otro por el lado más corto. */
export function turnBetween(from: number, to: number): number {
  const turn = (to - from) % TAU;
  if (turn > Math.PI) return turn - TAU;
  if (turn < -Math.PI) return turn + TAU;
  return turn;
}

export const polar = (angle: number, radius: number): Point => ({ x: Math.sin(angle) * radius, z: Math.cos(angle) * radius });
export const angleOf = (point: Point): number => Math.atan2(point.x, point.z);
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Un punto dicho desde adentro de algo girado, llevado a la isla. */
export function fromLocal(origin: Point, turn: number, local: Point): Point {
  const sin = Math.sin(turn);
  const cos = Math.cos(turn);
  return { x: origin.x + local.x * cos + local.z * sin, z: origin.z - local.x * sin + local.z * cos };
}

/** Lo contrario: un punto de la isla, dicho desde adentro de algo girado. */
export function toLocal(origin: Point, turn: number, point: Point): Point {
  return fromLocal({ x: 0, z: 0 }, -turn, { x: point.x - origin.x, z: point.z - origin.z });
}
