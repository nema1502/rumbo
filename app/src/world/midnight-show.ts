// Los fuegos de la medianoche, escritos como una partitura: qué se abre, cuándo y dónde. La tocan el motor (engine/) y el
// dibujo (flat/), cada uno a su manera, y por eso los dos hacen lo mismo en el mismo instante.
//
// Todo sale de cuántos segundos pasaron desde las doce, y de nada más: no hay azar ni memoria. Así dos pantallas muestran lo
// mismo, quien llega tarde cae en el lugar justo, y "El día otra vez" la puede pausar y volver atrás.
import { FIREWORKS_SECONDS } from "../lib/medianoche.ts";

/** Cómo se abre: el sauce, que cuelga; la palmera, de pocos brazos gordos; la bola; y el aro, que es el de la brújula. */
export type BurstKind = "willow" | "palm" | "ball" | "ring";

export interface Burst {
  kind: BurstKind;
  /** Cuándo se abre, en segundos desde las doce. */
  at: number;
  /** Dónde, en el cielo que quede arriba de la isla: `x` va de -1, el borde izquierdo, a 1; `y`, de 0, abajo, a 1. */
  x: number;
  y: number;
  /** Qué tan grande es, de 0 a 1. */
  size: number;
  /** Cuánto tarda en subir desde la isla. Los de las doce en punto no suben: se abren. */
  rise: number;
}

/** Cómo vuela cada uno. Las medidas van en unidades de la isla. */
export interface Flight {
  /** Cuánto se ve desde que se abre, en segundos. */
  lasts: number;
  /** Hasta dónde llega, con tamaño 0 y con tamaño 1. */
  reach: readonly [small: number, big: number];
  /** Cuánto frena el aire a sus chispas, y a qué velocidad terminan cayendo. */
  drag: number;
  fall: number;
}

export const FLIGHTS: Record<BurstKind, Flight> = {
  willow: { lasts: 4.6, reach: [5, 15.5], drag: 2.9, fall: 2.2 },
  palm: { lasts: 3.3, reach: [4, 11], drag: 2.4, fall: 2.3 },
  ball: { lasts: 2.6, reach: [3.4, 9.6], drag: 3.3, fall: 1.5 },
  ring: { lasts: 2.4, reach: [3.4, 9.4], drag: 3.2, fall: 1.1 },
};

/**
 * Lo que separa a un destello del siguiente, en segundos: así, en cualquier segundo entran tres como mucho. Con más, a una
 * persona con epilepsia fotosensible le puede dar una crisis. Lo cuida tests/mundo-medianoche.test.mjs.
 */
export const APART = 0.34;

const burst = (at: number, kind: BurstKind, x: number, y: number, size: number, rise = 1.15): Burst => ({ at, kind, x, y, size, rise });

export const SHOW: readonly Burst[] = [
  // Las doce: uno solo, enorme. Los de los costados le contestan cuando ya llegó el trueno
  burst(0, "willow", 0, 0.72, 1, 0),
  burst(1.3, "ball", -0.66, 0.58, 0.7, 0.75),
  burst(1.66, "ball", 0.66, 0.64, 0.7, 0.75),
  burst(2.02, "ring", 0, 1.02, 0.55, 0.9),
  // Mientras se escribe el año, los costados
  burst(5.3, "ball", -0.8, 0.7, 0.62),
  burst(5.7, "ball", 0.8, 0.76, 0.62),
  burst(6.4, "ring", -0.78, 0.96, 0.6),
  burst(6.8, "ring", 0.78, 1, 0.6),
  // La aguja encuentra el norte
  burst(7.9, "willow", 0, 0.98, 0.85),
  // Un respiro para mirar a la gente, y el segundo acto
  burst(14.4, "willow", 0.78, 0.8, 0.72),
  burst(15.2, "ball", -0.86, 0.6, 0.55),
  burst(15.75, "ring", 0.4, 1.04, 0.5),
  burst(16.4, "palm", 0.88, 0.62, 0.6),
  burst(16.9, "willow", -0.78, 0.86, 0.72),
  burst(17.8, "ball", 0.8, 1, 0.6),
  burst(18.3, "ring", -0.4, 1.04, 0.5),
  burst(18.9, "palm", -0.9, 0.7, 0.62),
  burst(19.35, "ball", 0.84, 0.66, 0.55),
  burst(20.2, "ball", -0.78, 1, 0.62),
  burst(20.7, "palm", 0.74, 0.92, 0.66),
  // La cascada cae del aro: arriba, pocos y grandes
  burst(22.4, "willow", -0.76, 0.82, 0.8),
  burst(23.8, "willow", 0.76, 0.86, 0.8),
  burst(25.4, "ring", 0, 1.06, 0.66),
  burst(26.8, "ball", -0.82, 0.72, 0.6),
  burst(27.4, "ball", 0.82, 0.76, 0.6),
  burst(28.6, "willow", 0, 1.02, 0.8),
  // El final: diez que se apuran, a un lado y al otro
  burst(30.4, "ball", -0.86, 0.62, 0.62),
  burst(30.95, "ball", 0.86, 0.66, 0.62),
  burst(31.45, "palm", -0.6, 1, 0.6),
  burst(31.91, "palm", 0.6, 1.02, 0.6),
  burst(32.33, "ring", -0.86, 0.88, 0.62),
  burst(32.72, "ring", 0.86, 0.9, 0.62),
  burst(33.08, "ball", -0.36, 1.06, 0.5),
  burst(33.42, "ball", 0.36, 1.06, 0.5),
  burst(33.76, "palm", -0.7, 1.04, 0.66),
  burst(34.1, "palm", 0.7, 1.04, 0.66),
  // Se apaga todo (dimAt), medio segundo no se mueve nada, y parece que terminó. Sube una sola línea de luz, y es el último: tres sauces que
  // llenan el cielo
  burst(37, "willow", 0, 0.94, 1, 1),
  burst(37.5, "willow", -0.66, 0.78, 0.94, 0),
  burst(37.86, "willow", 0.66, 0.82, 0.94, 0),
];

/** Cuándo se abre el último, el que estalla cuando parecía que ya había terminado. */
export const LAST_BURST = 37;
/** Cuánto tarda en llegar el trueno: a las doce y en el último fuego, la luz se ve antes de que nadie salte. */
export const THUNDER = 0.5;
/** Los tres golpes de la noche: el trueno de las doce, la aguja que se clava y el último trueno. Tiembla la isla entera. */
export const THUMPS: readonly number[] = [THUNDER, 7.9, LAST_BURST + THUNDER];

/** Parece que terminó: nadie salta ni se mueve hasta que llega el último trueno. */
export const HUSH = { from: 34.6, until: LAST_BURST + THUNDER };

/** Cuándo se apaga la última chispa. Ya es la noche dorada: caen mientras vuelve todo lo demás. */
export const LAST_SPARK = 42.5;

/**
 * Hasta dónde llega el primer acto: el año quedó escrito, la aguja encontró el norte y en el cielo no queda nada. "El día otra
 * vez" lo repite hasta acá (replay.ts): sin ese respiro, los fuegos se cortarían a la mitad.
 */
export const ACT_ONE_SECONDS = 13.2;

/** Si ese fuego está en el aire en ese segundo, subiendo o abierto. */
export const isInTheAir = ({ at, rise, kind }: Burst, since: number): boolean => since >= at - rise && since < at + FLIGHTS[kind].lasts;

/** Cuándo salen los chorros del aro: a las doce, cuando la aguja queda clavada y al final. Van siempre con un fuego de arriba. */
export const JETS_AT: readonly number[] = [0, 7.9, 30.4, 37];
/** Cuánto duran. */
export const JETS_LAST = 2.1;

/** Cuánto hace que salieron los últimos chorros. Infinity si todavía no salió ninguno. */
export function jetsAge(since: number): number {
  const last = JETS_AT.filter((at) => at <= since).pop();
  return last === undefined ? Infinity : since - last;
}

// ---------- El año ----------

/** Cuándo se empieza a prender cada cifra, y cuánto tarda en arder entera. También son destellos. */
export const DIGITS_AT: readonly number[] = [2.4, 3.1, 3.8, 4.5];
export const WRITE_SECONDS = 0.55;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Un azar que da siempre lo mismo para el mismo número: los fuegos son iguales en todas las pantallas. */
export function luck(seed: number): number {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return value - Math.floor(value);
}

// ---------- La luz ----------

/** Cuánto tarda en apagarse la luz que un fuego deja sobre la isla. */
const FADES = 0.9;

/** Cuánto alumbra un fuego en ese segundo. Sube de golpe y se va de a poco. */
export function lightOf({ at, size }: Burst, since: number): number {
  const age = since - at;
  return age <= 0 ? 0 : size * (1 - Math.exp(-age / 0.05)) * Math.exp(-age / FADES);
}

/** Cuánta luz de los fuegos le llega a la isla, de 0 a 1. */
export function glowAt(since: number): number {
  return 1 - Math.exp(-SHOW.reduce((sum, burst) => sum + lightOf(burst, since), 0) * 1.3);
}

/** El fogonazo: por un instante el cielo entero es de oro, de 0 a 1. Hay dos en toda la noche, el de las doce y el del último fuego. */
export function flashAt(since: number): number {
  const at = since >= LAST_BURST ? LAST_BURST : 0;
  return since < 0 ? 0 : clamp01((since - at) / 0.03) * Math.exp(-(since - at) / 0.48);
}

/** El falso final: cuánto se apaga la isla, de 0 a 1, entre los diez que se apuran y el último fuego, que la prende de golpe. */
export function dimAt(since: number): number {
  return since >= LAST_BURST ? 0 : clamp01((since - 34.3) / 1.2);
}

/** Cuántas luces de la isla quedan prendidas antes de las doce: en los últimos diez segundos se va una tanda por segundo. */
export function lightsLeft(since: number): number {
  if (since <= -10) return 1;
  if (since >= 0) return 0;
  const second = Math.floor(since + 10);
  // Cada tanda se apaga de un golpe, y no de a poco.
  return 1 - (second + clamp01((since + 10 - second) / 0.16)) / 10;
}

// ---------- La brújula ----------

/** Cuándo la aguja queda clavada en el norte, y cuántas vueltas da antes. */
export const NEEDLE_LOCKS = 7.9;
const TURNS = 7;

/** Cuánto le falta a la aguja para el norte, en vueltas. Frena de a poco, se pasa apenas y vuelve. */
export function needleTurns(since: number): number {
  const left = 1 - clamp01(since / NEEDLE_LOCKS);
  const spin = TURNS * left ** 2.6;
  const after = since - NEEDLE_LOCKS;
  const quiver = after > 0 ? 0.028 * Math.exp(-after * 1.9) * Math.sin(after * 9) : 0;
  return spin - quiver;
}

// ---------- Lo demás ----------

/** La cascada que cae del aro: cuánta cae, de 0 a 1. */
export function cascadeAt(since: number): number {
  const [from, until] = [21.5, 30.5];
  return clamp01((since - from) / 1.6) * clamp01((until - since) / 1.8);
}

/** Cuándo se mira de cerca a quienes llegaron juntos, y se dice cuántos son. Es el respiro entre los dos actos. */
export const PEOPLE = { from: 9.1, until: 13.4 };

/**
 * Cuánto festeja la gente que entró, de 0 a 1: salta toda con el trueno de las doce, cuando se la mira de cerca y al final. Cuando parece que
 * terminó se queda quieta, hasta el último trueno.
 */
export function joyAt(since: number): number {
  if (since < THUNDER || since > FIREWORKS_SECONDS + 2 || (since >= HUSH.from && since < HUSH.until)) return 0;
  const isBig = since < 3 || (since > PEOPLE.from - 0.6 && since < PEOPLE.until + 0.4) || since > 30;
  return isBig ? 1 : 0.6;
}

/**
 * Qué mira la cámara: el cielo con la isla abajo, la plaza mientras se cuentan los últimos diez, a la gente, la cascada desde un
 * paso atrás, o la noche dorada, que es como cualquier otra y hace lugar para el año.
 */
export type ShowView = "sky" | "plaza" | "people" | "cascade" | "night";

/** Null es que todavía no empezó. Sin nadie adentro no hay a quién mirar de cerca. */
export function viewAt(since: number, hasPeople: boolean): ShowView | null {
  if (since < -60) return null;
  if (since < -10) return "sky";
  if (since < -0.5) return "plaza";
  if (since >= FIREWORKS_SECONDS) return "night";
  if (hasPeople && since >= PEOPLE.from && since < PEOPLE.until) return "people";
  return cascadeAt(since) > 0 ? "cascade" : "sky";
}

/** El segundo de la foto: el año entero y varios fuegos abiertos. */
export const PHOTO_SECOND = 17.2;

/**
 * Qué segundo se muestra si la pantalla tiene que estar quieta, porque la persona pidió menos movimiento: la isla con sus luces
 * mientras se cuenta, la foto durante los fuegos, y después la noche dorada con todo en su lugar.
 */
export function stillSecond(since: number): number {
  if (since < 0) return Math.min(since, -10);
  return since < FIREWORKS_SECONDS ? PHOTO_SECOND : FIREWORKS_SECONDS + 60;
}
