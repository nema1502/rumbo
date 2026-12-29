// Qué pasa en el video para compartir, cuadro por cuadro. Es el día de la persona contado con la luz: se junta en el medio, y cada
// cosa que hizo prende lo suyo, de a una; cae el número de llegada, la credencial juega con la luz y el viento le mueve la ropa a la persona. Lo que no pasó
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
  /** De qué tamaño va el sello de haber estado: baja de grande, y con 1 está pegado. Con 0 no se ve. Quien no lo tiene, no lo dibuja. */
  seal: number;
  /** El destello del golpe del sello, de 1 a 0. */
  flash: number;
  /** Cuánto hace que el viento le mueve la ropa a la persona, en segundos. */
  sways: number;
}

/** Entera y quieta, como en la imagen. El video empieza y termina así: es su tapa, y al repetirse no salta. */
export const stillOf = (glow: Glow): Moment => ({ glow, wave: 9999, front: 0, needle: NEEDLE.turn, stamp: 1, turn: [0, 0], size: 1, seal: 1, flash: 0, sways: 0 });

/** Cuál de las cinco son las luces del marco. */
const LAMPS = 2;

/** Lo encendido, a partir de los resortes. Las luces del marco suben de a una y ninguna se vuelve a apagar: el resorte se pasa y vuelve. */
export function climbing(): (lights: readonly Spring[]) => number[] {
  let top = 0;
  return (lights) => lights.map(({ value, target }, i) => (i === LAMPS ? (top = Math.max(top, Math.min(value, target))) : value));
}

/** En segundos: quieta, la luz que se junta, la ola con la que vuelve a salir y lo que tarda cada cosa en prenderse. */
const [HOLD, GATHER, WAVE, EACH] = [0.4, 0.34, 1.1, 0.3];
/** Con el número ya estampado, cuánto juega con la luz, y cuánto se queda quieta al final. */
export const PLAY = 3.12;
const REST = 0.4;
/** El sello cae con la credencial ya en juego: cuándo, contado desde ahí, cuánto tarda, de qué tamaño baja y cuánto dura su destello. */
const [SEAL_AT, SEAL_FALL, SEAL_FROM, SEAL_FLASH] = [1, 0.4, 3.4, 0.3];
/** Del centro de la credencial a la esquina más lejana. */
const FAR = 430;
/** De qué tamaño aparece el número cuando cae, y con cuál no se ve. */
const [ABOVE, HIDDEN] = [1.75, 3];

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function* momentsOf(glow: Glow, hasNumber: boolean, hasSeal = false): Generator<Moment> {
  const still = stillOf(glow);
  for (let i = 0; i < HOLD * FPS; i++) yield still;
  for (let i = 1; i <= GATHER * FPS; i++) {
    const left = 1 - smooth(i / (GATHER * FPS));
    yield { ...still, wave: FAR * left, front: 0.35, stamp: Math.max(0.02, left), seal: left };
  }

  let last = 0;
  const starts = glow.map((value) => (value > 0 ? (last += EACH) - EACH : Infinity));
  const falls = last + 0.15;
  const plays = falls + 0.12;
  const lights = glow.map(() => new Spring(0, 70, 0.45));
  const lamps = climbing();
  const needle = Object.assign(new Spring(still.needle - 80, 60, 0.62), { target: still.needle });
  const stamp = Object.assign(new Spring(ABOVE, 250, 0.3), { target: 1, velocity: -9 });
  const size = new Spring(1, 320, 0.62);
  let isStruck = false;
  let isSealed = false;
  const lands = plays + SEAL_AT + SEAL_FALL;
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
    }
    if (hasSeal && !isSealed && t >= lands) [isSealed, size.velocity] = [true, -0.9];
    size.step(1 / FPS);
    const fallen = (t - lands + SEAL_FALL) / SEAL_FALL;
    const waved = Math.min(1, t / WAVE);
    const round = smooth((t - plays) / PLAY) * 2 * Math.PI;
    yield {
      glow: lamps(lights),
      wave: waved < 1 ? glide(waved) * FAR : still.wave,
      front: (1 - waved) ** 2,
      needle: needle.value,
      stamp: t < falls ? HIDDEN : stamp.value,
      turn: [Math.sin(round) * 0.95, (1 - Math.cos(round)) * 0.35],
      size: size.value,
      seal: fallen < 0 ? 0 : fallen >= 1 ? 1 : SEAL_FROM + (1 - SEAL_FROM) * fallen ** 2,
      flash: hasSeal && t >= lands ? Math.max(0, 1 - (t - lands) / SEAL_FLASH) : 0,
      sways: Math.max(0, Math.min(PLAY, t - plays)),
    };
  }
}
