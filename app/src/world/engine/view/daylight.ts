// La luz del día. Se mide en momentos: 0 amanece, 1 es mediodía, 2 atardece, 3 anochece y 4 es de noche. Cada mundo dice
// cómo se ve en cada uno (themes/), y acá se mezcla lo que haya entre dos.
import { Color } from "three";
import { clamp, lerp } from "../kit/math.ts";

/** Un valor para cada momento: al amanecer, al mediodía, al atardecer, cuando anochece y de noche. */
export type ByMoment<T> = readonly [dawn: T, noon: T, sunset: T, dusk: T, night: T];

const LAST_MOMENT = 4;

/** A qué hora es cada momento. En el medio, la luz va cambiando. */
const MOMENT_BY_HOUR: readonly (readonly [hour: number, moment: number])[] = [
  [0, 4],
  [5.4, 4],
  [6.6, 0],
  [10.5, 1],
  [16, 1.2],
  [18.2, 2],
  [19.4, 3.24],
  [20.4, 4],
  [24, 4],
];

/** El momento de una hora, de 0 a 24: el que se ve en vivo. */
export function momentAt(hour: number): number {
  const time = ((hour % 24) + 24) % 24;
  const next = MOMENT_BY_HOUR.findIndex(([until]) => time <= until);
  if (next <= 0) return LAST_MOMENT;
  const [fromHour, from] = MOMENT_BY_HOUR[next - 1]!;
  const [toHour, to] = MOMENT_BY_HOUR[next]!;
  return lerp(from, to, (time - fromHour) / (toHour - fromHour));
}

/** Lo que empieza a esta hora se arma con el sol cayendo, aunque ese día ya sea de noche: es la luz más linda que tiene. */
const SUNSET_HOURS = { from: 17.5, until: 19.75 };
const SUNSET = 2.2;

/** El momento mientras se arma: de día, de tarde, al atardecer o de noche. La hora justa ahí no dice nada. */
export function roughMomentAt(hour: number): number {
  if (hour >= SUNSET_HOURS.from && hour <= SUNSET_HOURS.until) return SUNSET;
  if (hour > SUNSET_HOURS.until || hour < 6.5) return LAST_MOMENT;
  return hour >= 14 ? 1.15 : 1;
}

/** Entre qué dos momentos está, y cuánto lleva del primero al segundo. */
function between(moment: number): { from: number; to: number; amount: number } {
  const now = clamp(moment, 0, LAST_MOMENT);
  const from = Math.min(LAST_MOMENT - 1, Math.floor(now));
  return { from, to: from + 1, amount: now - from };
}

export function numberAt(values: ByMoment<number>, moment: number): number {
  const { from, to, amount } = between(moment);
  return lerp(values[from]!, values[to]!, amount);
}

const mixed = new Color();

/** Escribe en `out` el color de ese momento. */
export function colorAt(values: ByMoment<string>, moment: number, out: Color): Color {
  const { from, to, amount } = between(moment);
  return out.set(values[from]!).lerp(mixed.set(values[to]!), amount);
}
