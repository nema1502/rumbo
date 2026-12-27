// La vuelta de lo que anda por el aro. Va y viene por un lado de la isla: no cruza el puente, que está al frente, ni tapa
// lo que se ve a lo lejos.
import { approach, polar, radians, turnBetween, type Point } from "../kit/math.ts";
import type { Tick } from "../kit/tick.ts";
import { LANE_RADIUS } from "../layout.ts";

const START = radians(222);
const END = radians(325);
/** En qué punto de la vuelta aparece, y cuánto avanza por segundo. */
const FIRST = radians(28);
const SPEED = 0.05;

export class Lane {
  private heading: number | null = null;

  step({ dt, time }: Tick): Point & { heading: number } {
    const length = END - START;
    const travelled = (FIRST + time * SPEED) % (length * 2);
    const returning = travelled > length;
    const angle = returning ? END - (travelled - length) : START + travelled;
    const course = angle + (returning ? Math.PI : 0);
    // La primera vez ya está mirando hacia donde va. Después, para volver, gira despacio.
    this.heading ??= course;
    this.heading += turnBetween(this.heading, course) * approach(0.9, dt);
    return { ...polar(angle, LANE_RADIUS), heading: this.heading };
  }
}
