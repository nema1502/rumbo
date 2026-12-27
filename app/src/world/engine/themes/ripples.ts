// Las ondas que se abren cuando algo cae: en el agua son espuma, y en el espacio, polvo que se enciende. Cuántas hay y por
// dónde van es lo mismo en los dos mundos; cómo se ven lo pinta cada uno con lo que recibe la placa.
import { Vector4, type IUniform } from "three";
import type { Point } from "../kit/math.ts";

/** Cuántas puede haber a la vez, y qué parte de su camino hacen por segundo. */
const LIMIT = 8;
const SPEED = 0.75;
/** Una onda que no está. */
const IDLE = -1;

export const RIPPLES_GLSL = /* glsl */ `
#define RIPPLES ${LIMIT}
// Cada onda: dónde nació, qué parte del camino lleva (negativo: no hay) y hasta dónde llega.
uniform vec4 uRipples[RIPPLES];
`;

export class Ripples {
  readonly uniform: IUniform<Vector4[]> = { value: Array.from({ length: LIMIT }, () => new Vector4(0, 0, IDLE, 0)) };
  private next = 0;

  /** Si hay alguna abriéndose. */
  get active(): boolean {
    return this.uniform.value.some(({ z }) => z !== IDLE);
  }

  open(at: Point, reach: number): void {
    this.uniform.value[this.next]!.set(at.x, at.z, 0, reach);
    this.next = (this.next + 1) % LIMIT;
  }

  step(dt: number): void {
    for (const ripple of this.uniform.value) {
      if (ripple.z === IDLE) continue;
      ripple.z += dt * SPEED;
      if (ripple.z > 1) ripple.z = IDLE;
    }
  }
}
