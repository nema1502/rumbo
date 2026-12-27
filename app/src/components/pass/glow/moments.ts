// Qué pasa en el video para compartir, cuadro por cuadro. Es el día de la persona contado con la luz: se junta en el medio, y cada
// cosa que hizo prende lo suyo, de a una; cae el número de llegada, la credencial juega con la luz y la persona saluda. Lo que no pasó
// no se prende. Acá no se dibuja nada, y se prueba solo (tests/credencial-video.test.mjs).
import type { Glow } from "../day.ts";
import { NEEDLE } from "./layout.ts";
import type { Lean } from "./lean.ts";
import { Spring, glide } from "./spring.ts";

export const FPS = 30;

export interface Moment {
  /** Cuánto está encendida cada parte. */
  glow: readonly number[];
  /** Hasta dónde llegó la ola que la prende, en px, y cuánto se le ve el borde. */
  wave: number;
  front: number;
  /** Para dónde apunta la aguja, en grados. */
  needle: number;
  /** De qué tamaño va el número. Con más de 2,2 todavía no se ve. */
  stamp: number;
  /** Cuánto se inclina la credencial, de -1 a 1 en cada eje, y cuánto cedió con el golpe del número. */
  turn: Lean;
  size: number;
  /** Cuánto hace que la persona saluda, en segundos. */
  greets: number;
}

/** Entera y quieta, como en la imagen. El video empieza y termina así: es su tapa, y al repetirse no salta. */
export const stillOf = (glow: Glow): Moment => ({ glow, wave: 9999, front: 0, needle: NEEDLE.turn, stamp: 1, turn: [0, 0], size: 1, greets: 0 });

/** En segundos: quieta, la luz que se junta, la ola con la que vuelve a salir y lo que tarda cada cosa en prenderse. */
const [HOLD, GATHER, WAVE, EACH] = [0.4, 0.34, 1.1, 0.3];
/** Con el número ya estampado, cuánto juega con la luz, y cuánto se queda quieta al final. */
const [PLAY, REST] = [3.12, 0.4];
/** Del centro de la credencial a la esquina más lejana. */
const FAR = 430;
/** De qué tamaño aparece el número cuando cae, y con cuál no se ve. */
const [ABOVE, HIDDEN] = [1.75, 3];

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function* momentsOf(glow: Glow, hasNumber: boolean): Generator<Moment> {
  const still = stillOf(glow);
  for (let i = 0; i < HOLD * FPS; i++) yield still;
  for (let i = 1; i <= GATHER * FPS; i++) {
    const left = 1 - smooth(i / (GATHER * FPS));
    yield { ...still, wave: FAR * left, front: 0.35, stamp: Math.max(0.02, left) };
  }

  let last = 0;
  const starts = glow.map((value) => (value > 0 ? (last += EACH) - EACH : Infinity));
  const falls = last + 0.15;
  const plays = falls + 0.12;
  const lights = glow.map(() => new Spring(0, 70, 0.45));
  const needle = Object.assign(new Spring(still.needle - 80, 60, 0.62), { target: still.needle });
  const stamp = Object.assign(new Spring(ABOVE, 250, 0.3), { target: 1, velocity: -9 });
  const size = new Spring(1, 320, 0.62);
  let isStruck = false;
  for (let i = 0; i < (plays + PLAY + REST) * FPS; i++) {
    const t = i / FPS;
    lights.forEach((light, k) => {
      if (t < starts[k]!) return;
      light.target = glow[k]!;
      light.step(1 / FPS);
    });
    if (t >= starts[3]!) needle.step(1 / FPS);
    if (hasNumber && t >= falls) {
      stamp.step(1 / FPS);
      // El golpe: la credencial cede y vuelve
      if (!isStruck && stamp.value < 1.04) [isStruck, size.velocity] = [true, -1.15];
      size.step(1 / FPS);
    }
    const waved = Math.min(1, t / WAVE);
    const round = smooth((t - plays) / PLAY) * 2 * Math.PI;
    yield {
      glow: lights.map(({ value }) => value),
      wave: waved < 1 ? glide(waved) * FAR : still.wave,
      front: (1 - waved) ** 2,
      needle: needle.value,
      stamp: t < falls ? HIDDEN : stamp.value,
      turn: [Math.sin(round) * 0.95, (1 - Math.cos(round)) * 0.35],
      size: size.value,
      greets: Math.max(0, Math.min(PLAY, t - plays)),
    };
  }
}
