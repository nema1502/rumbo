// Los sonidos de la medianoche, hechos enteros con cuentas: nada grabado y nada bajado. Por eso no hay ningún archivo de audio, ni
// licencia que mirar. Con las mismas semillas da siempre lo mismo, muestra por muestra. No necesita un navegador.
//
// Que no suene a máquina sale de tres cosas. Lo que se golpea tiene los modos de un objeto de verdad, de a pares apenas desparejos:
// por eso late. Ningún golpe es uno solo: rebota, y trae las paredes de alrededor. Y nada se repite igual: cada uno tiene sus
// versiones. Las proporciones, lo que tarda en apagarse cada parte y el dibujo de los rebotes se midieron en grabaciones de verdad.
import { WRITE_SECONDS } from "../midnight-show.ts";
import { AIR, type SoundKind } from "./score.ts";

export const RATE = 48_000;
const TAU = Math.PI * 2;

/** Un sonido listo para tocar, con su pico en 1. Uno o dos canales. */
export type Take = readonly Float32Array<ArrayBuffer>[];
/** Uno que se está haciendo. Los largos paran cada tanto: así se los hace de a pedazos, sin trabar la pantalla. */
export type Making = Generator<undefined, Take, undefined>;
/** Cada cuántas muestras paran: una décima de segundo, que es una milésima de trabajo. */
const BLOCK = 4800;

// ---------- Herramientas ----------

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, share: number): number => from + (to - from) * share;
/** Una subida sin esquinas, de cero a uno. */
const ease = (k: number): number => (k >= 1 ? 1 : k <= 0 ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * k));
export const decibels = (value: number): number => 10 ** (value / 20);
const silence = (seconds: number): Float32Array<ArrayBuffer> => new Float32Array(Math.round(seconds * RATE));

type Dice = () => number;
/** Azar que siempre da lo mismo. */
function dice(seed: number): Dice {
  let state = (seed * 2654435761) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let k = Math.imul(state ^ (state >>> 15), 1 | state);
    k = (k + Math.imul(k ^ (k >>> 7), 61 | k)) ^ k;
    return ((k ^ (k >>> 14)) >>> 0) / 4294967296;
  };
}
/** Entre dos valores, y para un lado o para el otro. */
const between = (random: Dice, from: number, to: number): number => lerp(from, to, random());
const about = (random: Dice, share: number): number => 1 + share * (random() * 2 - 1);

/** Lo deja con el pico en 1, los dos canales por igual, y se asegura de que termine en cero. */
function* finish(sides: Float32Array<ArrayBuffer>[], fade = 0.02): Making {
  let top = 1e-9;
  for (const side of sides) {
    for (let i = 0; i < side.length; i++) {
      top = Math.max(top, Math.abs(side[i]!));
      if (i % (BLOCK * 8) === 0) yield;
    }
  }
  const tail = Math.round(fade * RATE);
  for (const side of sides) {
    for (let i = 0; i < side.length; i++) {
      side[i]! *= (1 / top) * ease((side.length - i) / tail);
      if (i % (BLOCK * 8) === 0) yield;
    }
  }
  return sides;
}

/** Un filtro que se puede mover mientras suena: da lo de abajo, lo del medio y lo de arriba de una altura. */
class Filter {
  low = 0;
  band = 0;
  high = 0;
  private one = 0;
  private two = 0;
  private g = 0;
  private k = 1;

  constructor(freq: number, q = Math.SQRT1_2) {
    this.tune(freq, q);
  }
  tune(freq: number, q: number): void {
    this.g = Math.tan((Math.PI * Math.min(freq, RATE * 0.45)) / RATE);
    this.k = 1 / q;
  }
  step(value: number): this {
    const { g, k } = this;
    this.band = (this.one + g * (value - this.two)) / (1 + g * (g + k));
    this.low = this.two + g * this.band;
    this.high = value - k * this.band - this.low;
    this.one = 2 * this.band - this.one;
    this.two = 2 * this.low - this.two;
    return this;
  }
}

/** Cada modo de lo que se golpea: su altura, su fuerza y lo que tarda en apagarse, en segundos hasta sesenta decibeles menos. */
type Mode = readonly [ratio: number, level: number, ring: number];
interface Strike {
  freq: number;
  modes: readonly Mode[];
  /** Cuánto tarda el golpe en llegar a su pico: el fieltro y el nudillo, más que el metal. */
  attack: number;
  random: Dice;
  /** Cuánto se separan los dos modos de cada par, y cuánto cambia la fuerza de cada uno según dónde cayó el golpe. */
  split?: number;
  uneven?: number;
  /** Dónde empieza, y con qué fuerza. */
  at?: number;
  level?: number;
}

/** Algo que se golpea y suena con sus modos. Cada uno son dos, apenas desparejos, como en cualquier cosa hecha a mano. */
function strike(sound: Float32Array, { freq, modes, attack, random, split = 0.0016, uneven = 0.25, at = 0, level = 1 }: Strike): Float32Array {
  const start = Math.round(at * RATE);
  const rise = Math.max(1, Math.round(attack * RATE));
  for (const [ratio, strength, ring] of modes) {
    const mine = level * strength * about(random, uneven);
    // Uno manda y el otro lo hace latir. Si fueran iguales, cada tanto se callarían del todo
    const share = between(random, 0.12, 0.32);
    for (const [turn, part] of [[1 - split / 2, share], [1 + split / 2, 1 - share]] as const) {
      const angle = (TAU * freq * ratio * turn) / RATE;
      if (angle > 2.6) continue;
      const keep = 10 ** (-3 / (ring * RATE));
      const [a, b] = [2 * keep * Math.cos(angle), keep * keep];
      const until = Math.min(sound.length, start + Math.round(ring * RATE * 1.4));
      let before = 0;
      let now = keep * Math.sin(angle);
      for (let i = start + 1; i < until; i++) {
        const late = i - start;
        sound[i]! += mine * part * now * (late < rise ? ease(late / rise) : 1);
        const next = a * now - b * before;
        before = now;
        now = next;
      }
    }
  }
  return sound;
}

interface Dust {
  /** Entre qué alturas. */
  low: number;
  high: number;
  level: number;
  /** En cuánto se apaga. */
  fall: number;
  attack?: number;
  at?: number;
  random: Dice;
}

/** Un soplo de ruido: lo que raspa, lo que roza, lo que se rompe. */
function dust(sound: Float32Array, { low, high, level, fall, attack = 0.0006, at = 0, random }: Dust): Float32Array {
  const [above, below] = [new Filter(low), new Filter(high)];
  const start = Math.round(at * RATE);
  const until = Math.min(sound.length, start + Math.round((attack + fall * 8) * RATE));
  for (let i = start; i < until; i++) {
    const t = (i - start) / RATE;
    const value = below.step(above.step(random() * 2 - 1).high).low;
    sound[i]! += value * level * ease(t / attack) * Math.exp(-t / fall);
  }
  return sound;
}

// ---------- Lo que se golpea ----------

/**
 * Una copa y un cuchillo. Sus modos son los de una copa de verdad: cada anillo que se deforma suena a 1, 2.48, 4.71 y 7.47 veces el
 * primero. El golpe es puro brillo, y lo que queda cantando es el primero, que late.
 */
function* glass(turn: number): Making {
  const random = dice(101 + turn);
  const sound = silence(2.4);
  const hit = (at: number, level: number) => {
    strike(sound, { freq: 1590, modes: [[1, 0.62, 2.1], [2.48, 0.24, 1], [4.71, 0.18, 0.42], [7.47, 0.26, 0.18]], attack: 0.0004, random, split: 0.0014, uneven: 0.45, at, level });
    // El cuchillo también suena, corto, porque está en la mano
    strike(sound, { freq: 2870, modes: [[1, 0.1, 0.07], [2.31, 0.16, 0.05], [3.52, 0.12, 0.035]], attack: 0.0003, random, uneven: 0.6, at, level });
    dust(sound, { low: 3200, high: 14_000, level: 0.9 * level, fall: 0.0011, attack: 0.0002, at, random });
  };
  hit(0, 1);
  // A veces el cuchillo rebota
  if (turn % 3 === 1) hit(between(random, 0.05, 0.07), 0.16);
  return yield* finish([sound]);
}

/** El relé de un foco: dos chispazos de metal muy juntos. */
function* lamp(turn: number): Making {
  const random = dice(201 + turn);
  const sound = silence(0.16);
  const gap = between(random, 0.0025, 0.007);
  for (const [at, level] of [[0, 0.7], [gap, 1], [gap + between(random, 0.006, 0.011), 0.22]] as const) {
    dust(sound, { low: 1800, high: 9500, level, fall: 0.0012, attack: 0.0002, at, random });
    strike(sound, { freq: 2420, modes: [[1, 0.34, 0.045], [1.73, 0.3, 0.035], [2.9, 0.24, 0.025], [0.36, 0.2, 0.05]], attack: 0.0003, random, uneven: 0.5, at, level });
  }
  return yield* finish([sound], 0.01);
}

/**
 * Una llave de luz de teatro, de las que se bajan con toda la mano. Primero el contacto, que no es uno solo: el metal pega y repica.
 * Y veintiocho milésimas después, el golpe de la palanca contra la caja.
 */
function* lever(turn: number): Making {
  const random = dice(301 + turn);
  const sound = silence(0.7);
  const metal: Mode[] = [[0.41, 0.2, 0.14], [1, 0.5, 0.11], [1.57, 0.55, 0.09], [2.34, 0.5, 0.07], [3.41, 0.38, 0.05], [4.9, 0.26, 0.035], [6.7, 0.16, 0.025]];
  const freq = 1030 * about(random, 0.02);
  for (const [at, level] of [[0, 0.75], [between(random, 0.0035, 0.006), 1], [between(random, 0.0105, 0.015), 0.42], [between(random, 0.018, 0.023), 0.2]] as const) {
    dust(sound, { low: 900, high: 7800, level: 2 * level, fall: 0.0032, attack: 0.0003, at, random });
    strike(sound, { freq, modes: metal, attack: 0.0004, random, uneven: 0.55, split: 0.006, at, level: 0.54 * level });
  }
  // La caja: madera y hierro. Lo de abajo se siente, y lo del medio es lo que llega a un parlante chico
  const box = between(random, 0.026, 0.031);
  strike(sound, { freq: 121 * about(random, 0.03), modes: [[0.52, 0.4, 0.22], [1, 0.72, 0.2], [1.62, 0.8, 0.17], [2.42, 1, 0.13], [3.71, 0.95, 0.1], [5.6, 0.75, 0.075], [8.3, 0.45, 0.05]], attack: 0.0022, random, split: 0.012, at: box, level: 0.75 });
  dust(sound, { low: 90, high: 900, level: 2.2, fall: 0.011, attack: 0.0015, at: box, random });
  // Y el resorte que queda temblando
  strike(sound, { freq: 2110, modes: [[1, 0.05, 0.3], [1.31, 0.04, 0.24]], attack: 0.004, random, at: box + 0.008 });
  return yield* finish([sound]);
}

/** El corazón, oído desde adentro: no pega, empuja. Lleva algo de medios para que se note en un parlante chico. */
function* heart(turn: number): Making {
  const random = dice(401 + turn);
  const [rises, falls, high, low] = turn ? [0.015, 0.05, 102, 64] : [0.021, 0.066, 86, 54];
  const sound = silence(0.34);
  const [muscle, valve] = [new Filter(150), new Filter(300, 0.9)];
  let phase = 0;
  for (let i = 0; i < sound.length; i++) {
    const t = i / RATE;
    phase += (TAU * (low + (high - low) * Math.exp(-t / 0.045))) / RATE;
    const noise = random() * 2 - 1;
    const push = ease(t / rises) * Math.exp(-((t / falls) ** 1.7));
    sound[i] = Math.tanh(2.6 * (Math.sin(phase) + 2.4 * muscle.step(noise).low) * push) + valve.step(noise).band * 3.4 * ease(t / 0.012) * Math.exp(-t / 0.026);
  }
  return yield* finish([sound], 0.08);
}

/** Un nudillo en una puerta de madera, y la puerta entera que contesta. */
function* knuckle(turn: number): Making {
  const random = dice(451 + turn);
  const sound = silence(0.5);
  const door = 118 * (turn ? 1.03 : 1);
  strike(sound, { freq: door, modes: [[1, 0.24, 0.17], [1.72, 0.36, 0.14], [2.63, 0.55, 0.12], [4.1, 1, 0.095], [5.6, 0.9, 0.075], [7.9, 0.7, 0.05], [11.7, 0.36, 0.03]], attack: 0.0012, random, split: 0.015, uneven: 0.35 });
  dust(sound, { low: 500, high: 4600, level: 2.2, fall: 0.004, attack: 0.0008, random });
  // Los otros dos nudillos llegan un instante después
  for (const at of [between(random, 0.004, 0.008), between(random, 0.01, 0.016)]) dust(sound, { low: 350, high: 2400, level: 0.6, fall: 0.004, attack: 0.001, at, random });
  return yield* finish([sound]);
}

/** Los pasos de una escala de cinco notas: en cualquier orden suenan bien. */
const FIVE = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];

/** Un palito contra una tablilla de madera. */
function* wood(turn: number): Making {
  const random = dice(651 + turn);
  const sound = silence(0.3);
  const freq = 293.7 * FIVE[turn % 5]! * 2 ** Math.floor(turn / 5);
  strike(sound, { freq, modes: [[1, 1, 0.13], [2.72, 0.42, 0.06], [5.1, 0.16, 0.03]], attack: 0.0012, random, split: 0.004 });
  dust(sound, { low: 400, high: 3800, level: 0.9, fall: 0.0028, attack: 0.0006, random });
  return yield* finish([sound]);
}

/** Un diente del trinquete: una lengüeta de metal que cae de un diente al otro. */
function* ratchet(turn: number): Making {
  const random = dice(501 + turn);
  const sound = silence(0.3);
  for (const [at, level] of [[0, 0.55], [between(random, 0.004, 0.007), 1]] as const) {
    dust(sound, { low: 2400, high: 13_000, level: 1.1 * level, fall: 0.0016, attack: 0.0002, at, random });
    strike(sound, { freq: 1740, modes: [[1, 0.36, 0.09], [1.53, 0.4, 0.07], [2.62, 0.42, 0.06], [4.05, 0.36, 0.045], [5.7, 0.22, 0.03]], attack: 0.0003, random, uneven: 0.5, split: 0.004, at, level: 0.6 * level });
  }
  // El hierro grande que lo sostiene
  strike(sound, { freq: 212, modes: [[1, 0.5, 0.11], [2.4, 0.42, 0.08], [3.9, 0.3, 0.06]], attack: 0.0015, random, split: 0.01, at: 0.006, level: 0.3 });
  return yield* finish([sound]);
}

/** La aguja que se clava: primero el golpe en la piedra, y encima el metal que queda cantando. */
function* lock(): Making {
  const random = dice(601);
  const sound = silence(3.2);
  // Cada altura del metal son varias muy juntas: es lo que hace que raspe y no silbe
  const metal: Mode[] = [[1, 0.42, 2.9], [1.51, 0.26, 2.2], [2.76, 0.46, 2.4], [3.26, 0.46, 2.7], [3.9, 0.24, 1.4], [5.4, 0.3, 1.6], [5.66, 0.28, 2.1], [8.9, 0.14, 0.6]];
  for (const [shift, level] of [[1, 0.36], [1.0043, 0.27], [0.9931, 0.2]] as const) {
    strike(sound, { freq: 1318 * shift, modes: metal, attack: 0.0006, random, split: 0.0021, uneven: 0.5, level });
    yield;
  }
  dust(sound, { low: 1500, high: 12_000, level: 1.5, fall: 0.006, attack: 0.0003, random });
  strike(sound, { freq: 82, modes: [[1, 1, 0.34], [1.53, 0.85, 0.26], [2.42, 1, 0.2], [3.71, 0.9, 0.15], [5.2, 0.6, 0.11], [7.3, 0.35, 0.07]], attack: 0.0016, random, split: 0.012, at: 0.002, level: 0.9 });
  dust(sound, { low: 70, high: 900, level: 3.2, fall: 0.022, attack: 0.0015, at: 0.002, random });
  dust(sound, { low: 110, high: 1500, level: 0.8, fall: 0.075, attack: 0.004, at: 0.004, random });
  // Vibra unas veces antes de quedarse quieta
  dust(sound, { low: 180, high: 1400, level: 0.7, fall: 0.016, attack: 0.002, at: 0.068, random });
  dust(sound, { low: 180, high: 1100, level: 0.32, fall: 0.014, attack: 0.002, at: 0.121, random });
  return yield* finish([sound], 0.3);
}

/**
 * Una campana de iglesia. Su nota es la que se canta, pero abajo suena otra más grave que queda mucho más tiempo, y arriba la tercera
 * menor que tienen todas las de bronce. Cada una de esas notas son dos: por eso la campana va y viene.
 */
function* bell(turn: number): Making {
  const random = dice(701 + turn);
  const sound = silence(6.5);
  const modes: Mode[] = [
    [0.5, 0.5, 17], [1, 0.72, 11], [1.19, 0.46, 8.5], [1.5, 0.24, 5.5], [2, 0.7, 5.2], [2.51, 0.2, 2.6], [2.66, 0.24, 2.4], [3.01, 0.36, 2.2],
    [4.16, 0.28, 1.3], [5.43, 0.2, 0.8], [6.79, 0.14, 0.5], [8.21, 0.09, 0.3],
  ];
  for (const mode of modes) {
    strike(sound, { freq: 392, modes: [mode], attack: 0.0016, random, split: 0.0022, uneven: 0.35 });
    yield;
  }
  // El badajo
  dust(sound, { low: 700, high: 6200, level: 1.1, fall: 0.007, attack: 0.0008, random });
  strike(sound, { freq: 158, modes: [[1, 0.3, 0.12], [2.3, 0.24, 0.09]], attack: 0.003, random, split: 0.02 });
  return yield* finish([sound], 1.6);
}

// ---------- La pólvora ----------

interface Blast {
  seconds: number;
  /** Cuánta pólvora, de 0 a 1: más es más grave, más largo y con más cuerpo. */
  weight: number;
  /** Cuánto dura lo que queda rodando. */
  roll: number;
}
/** Diez truenos distintos: el de las doce, dos sauces, dos palmeras, tres bolas y dos aros. Y el último, el más largo. */
const BLASTS: readonly Blast[] = [
  { seconds: 4, weight: 1, roll: 0.95 },
  { seconds: 3.2, weight: 0.86, roll: 0.86 },
  { seconds: 3.2, weight: 0.9, roll: 0.8 },
  { seconds: 2.6, weight: 0.6, roll: 0.76 },
  { seconds: 2.6, weight: 0.52, roll: 0.82 },
  { seconds: 2.5, weight: 0.38, roll: 0.74 },
  { seconds: 2.5, weight: 0.45, roll: 0.7 },
  { seconds: 2.5, weight: 0.3, roll: 0.78 },
  { seconds: 2.3, weight: 0.2, roll: 0.68 },
  { seconds: 2.3, weight: 0.26, roll: 0.72 },
  { seconds: 5.2, weight: 1, roll: 1.4 },
];
/** Cuánto más bajo que el golpe queda lo que sigue: en los de verdad es menos todavía. */
const BODY = 0.38;
/** Las casas de enfrente: cuándo contesta cada una, con cuánta fuerza y de qué lado. */
const WALLS: readonly (readonly [late: number, level: number, side: number])[] = [[0.118, -9, -0.75], [0.207, -12, 0.7], [0.331, -14, -0.5], [0.489, -18, 0.85], [0.742, -22, -0.7]];

/**
 * El trueno de un fuego. Empieza con una onda de presión, que dura unas milésimas y rebota enseguida en el piso y en todo lo que hay
 * cerca; atrás viene el aire que se desgarra; después contestan las casas, una de cada lado; y queda algo rodando a lo lejos, que no
 * se apaga parejo.
 */
function* boom(turn: number): Making {
  const { seconds, weight, roll } = BLASTS[turn]!;
  const random = dice(901 + turn);
  const sides = [silence(seconds), silence(seconds)];
  const size = sides[0]!.length;

  // La onda: el aire empuja un milésimo, tira dos, y queda temblando. Es lo que más pega, y tan fuerte que siempre sale aplastada:
  // en cualquier grabación de un fuego el micrófono no da más
  const blows = [silence(0.2), silence(0.2)];
  const press = (at: number, level: number, freq: number, spread: number) => {
    blows.forEach((blow, s) => {
      const start = Math.max(0, Math.round((at + spread * s) * RATE));
      const until = Math.min(blow.length, start + Math.round((5 / freq) * RATE));
      for (let i = start; i < until; i++) {
        const t = (i - start) / RATE;
        blow[i]! += level * ease(t / 0.0002) * Math.cos(TAU * freq * t) * Math.exp((-t * freq) / lerp(0.62, 1, weight));
      }
    });
  };
  const wave = lerp(250, 138, weight) * about(random, 0.1);
  press(0, 3.2, wave, 0);
  press(between(random, 0.004, 0.0075), 0.9, wave * 1.3, 0.0004);
  for (let i = 0; i < 18; i++) {
    const late = 0.008 + 0.095 * random() ** 1.6;
    press(late, (random() < 0.4 ? -1 : 1) * 0.55 * Math.exp(-late / 0.028) * about(random, 0.5), wave * between(random, 0.7, 2.6), between(random, -0.0016, 0.0016));
  }

  // El vientre: cae de golpe, y no es una nota porque nunca se queda quieto
  const shake = new Filter(34);
  let phase = 0;
  const belly = silence(seconds);
  const fall = lerp(0.045, 0.1, weight);
  for (let i = 0; i < size; i++) {
    const t = i / RATE;
    const loose = shake.step(random() * 2 - 1).low * 9;
    phase += (TAU * lerp(1.6, 1.08, weight) * (38 + 58 * Math.exp(-t / 0.07)) * (1 + 0.6 * loose)) / RATE;
    belly[i] = Math.tanh(2.2 * Math.sin(phase)) * Math.exp(-t / fall) * ease(t / 0.003);
    if (i % BLOCK === 0) yield;
  }

  for (const [s, side] of sides.entries()) {
    const own = dice(951 + turn * 2 + s);
    // El aire que se desgarra: arranca entero y enseguida queda solo lo grave
    const tear = new Filter(5200);
    const [chest, tail, under, floor] = [new Filter(620), new Filter(300), new Filter(105), new Filter(48)];
    const [quick, slow, slower] = [new Filter(15), new Filter(5.5), new Filter(1.7)];
    for (let i = 0; i < size; i++) {
      const t = i / RATE;
      if (i % 16 === 0) {
        tear.tune(420 + 8800 * Math.exp(-t / 0.024), 0.6);
        chest.tune(250 + 520 * Math.exp(-t / 0.07), 0.7);
        tail.tune(210 + 330 * Math.exp(-t / (roll * 0.6)), 0.6);
      }
      const noise = own() * 2 - 1;
      const torn = tear.step(noise).low * (0.6 * Math.exp(-t / 0.0045) + 0.15 * Math.exp(-t / 0.045) + 0.024 * Math.exp(-t / 0.5)) * ease(t / 0.0009);
      const body = chest.step(noise).low * (Math.exp(-t / lerp(0.03, 0.062, weight)) + 0.2 * Math.exp(-t / 0.2)) * ease(t / 0.003) * lerp(1.6, 2.5, weight);
      // Lo que rueda va y viene, como un trueno de tormenta
      const sway = Math.max(0.15, 1 + 17 * quick.step(own() * 2 - 1).low + 26 * slow.step(own() * 2 - 1).low + 30 * slower.step(own() * 2 - 1).low);
      const rolling = tail.step(noise).low * sway * ease((t - 0.05) / 0.5) * Math.exp(-t / roll) * lerp(0.62, 0.95, weight);
      side[i]! += torn * 1.7 + under.step(body + rolling).high + belly[i]! * lerp(0.15, 0.3, weight);
      if (i % BLOCK === 0) yield;
    }
    // Las casas
    for (const [n, [late, level, from]] of WALLS.entries()) {
      const mine = decibels(level) * (1 + (s ? from : -from)) * lerp(1.1, 1.7, weight);
      const [body, dull, duller] = [new Filter(210 * about(random, 0.2), 0.9), new Filter(lerp(950, 480, n / 4)), new Filter(lerp(1700, 800, n / 4))];
      const start = Math.round((late * about(random, 0.06) + 0.0012 * s) * RATE);
      const [rise, lasts] = [0.003 + 0.005 * n, 0.028 + 0.017 * n];
      for (let i = start; i < Math.min(size, start + Math.round(lasts * 8 * RATE)); i++) {
        const t = (i - start) / RATE;
        const noise = own() * 2 - 1;
        side[i]! += duller.step(body.step(noise).band * 2.6 + dull.step(noise).low * 1.7).low * mine * ease(t / rise) * Math.exp(-t / lasts);
      }
      yield;
    }
    // Lo que queda sonando se aplasta, como en cualquier grabación de cerca, y la onda pasa por encima. Lo que ningún parlante mueve se saca
    const blow = blows[s]!;
    for (let i = 0; i < size; i++) side[i] = floor.step(BODY * Math.tanh((lerp(1.3, 2.4, weight) * side[i]!) / BODY) + Math.tanh(blow[i] ?? 0)).high;
    yield;
  }
  return yield* finish(sides, 0.5);
}

/** Las chispas de un sauce: miles de estallidos mínimos, cada uno distinto y de otro lado, que se van apagando. */
function* crackle(turn: number): Making {
  const random = dice(1101 + turn);
  const seconds = 3.7;
  const sides = [silence(seconds), silence(seconds)];
  let at = 0;
  for (let n = 0; ; n++) {
    if (n % 40 === 0) yield;
    // Noventa por segundo, y la mitad cada 0,9 segundos. Vienen de a racimos
    at += -Math.log(1 - random() * 0.999) / (90 * 0.5 ** (at / 0.9) + 2) * (random() < 0.3 ? 0.25 : 1.3);
    if (at > seconds - 0.1) break;
    const side = random();
    const isBig = random() < 0.2;
    const level = (0.09 + 0.91 * random() ** 3.4) * decibels(-18 * (at / seconds)) * (isBig ? 1.2 : 1);
    const center = isBig ? between(random, 800, 2400) : between(random, 2400, 7200);
    const band = new Filter(center, 1.1);
    const fall = between(random, 0.0004, isBig ? 0.0026 : 0.0013);
    const echo = Math.round(between(random, 0.011, 0.048) * RATE);
    const start = Math.round(at * RATE);
    for (let i = 0; i < fall * 9 * RATE; i++) {
      const value = band.step(random() * 2 - 1).band * level * ease(i / 9) * Math.exp(-i / (fall * RATE));
      const [left, right] = [value * Math.sqrt(1 - side), value * Math.sqrt(side)];
      sides[0]![start + i]! += left;
      sides[1]![start + i]! += right;
      if (start + i + echo < sides[0]!.length) {
        sides[0]![start + i + echo]! += right * 0.2;
        sides[1]![start + i + echo]! += left * 0.2;
      }
    }
  }
  // Y el aire que queda quemándose
  for (const side of sides) {
    const [above, below] = [new Filter(2600), new Filter(8200)];
    for (let i = 0; i < side.length; i++) {
      const t = i / RATE;
      side[i]! += below.step(above.step(random() * 2 - 1).high).low * 0.032 * ease(t / 0.35) * Math.exp(-t / 1.15);
      if (i % BLOCK === 0) yield;
    }
  }
  return yield* finish(sides, 0.4);
}

/** La mecha de una cifra: chisporrotea cada vez más fuerte, y al prenderse suelta el aire. */
function* fuse(turn: number): Making {
  const random = dice(1201 + turn);
  const burns = WRITE_SECONDS;
  const sound = silence(1.1);
  const [above, below, puff] = [new Filter(2300), new Filter(9000), new Filter(700, 0.8)];
  let spit = 0;
  for (let i = 0; i < sound.length; i++) {
    const t = i / RATE;
    if (random() < 0.007) spit = Math.max(spit, random() ** 3 * 3.2);
    spit *= 0.9935;
    const noise = random() * 2 - 1;
    const hiss = below.step(above.step(noise).high).low * (0.55 + spit);
    const grows = t < burns ? decibels(-14 * (1 - t / burns)) * ease(t / 0.03) : Math.exp(-(t - burns) / 0.06);
    const lit = t - burns + 0.02;
    if (i % 16 === 0) puff.tune(lit < 0 ? 700 : lerp(2600, 420, clamp01(lit / 0.32) ** 0.6), 0.8);
    const blow = puff.step(noise).band * (lit < 0 ? 0 : ease(lit / 0.018) * Math.exp(-lit / 0.09));
    sound[i] = hiss * grows * 0.55 + blow * 1.5;
  }
  return yield* finish([sound], 0.1);
}

/** La cascada: arena que cae, con alguna chispa. Sube en segundo y medio, y se va en dos. */
function* hiss(): Making {
  const seconds = 9;
  const sides = [silence(seconds), silence(seconds)];
  for (const [s, side] of sides.entries()) {
    const random = dice(1301 + s);
    const [above, below, slow] = [new Filter(1900), new Filter(7600), new Filter(2.2)];
    let spit = 0;
    for (let i = 0; i < side.length; i++) {
      const t = i / RATE;
      if (random() < 0.0009) spit = Math.max(spit, random() ** 4 * 5);
      spit *= 0.988;
      const sway = 1 + 14 * slow.step(random() * 2 - 1).low;
      side[i] = below.step(above.step(random() * 2 - 1).high).low * (sway + spit) * ease(t / 1.6) * ease((seconds - t) / 1.9);
      if (i % BLOCK === 0) yield;
    }
  }
  return yield* finish(sides, 0.1);
}

/** El mortero que tira el último cohete: aire que sale de golpe de un caño. */
function* mortar(): Making {
  const random = dice(1401);
  const sound = silence(0.9);
  // Un caño tapado de un lado suena con sus armónicos impares
  strike(sound, { freq: 92, modes: [[1, 1, 0.42], [3.02, 0.62, 0.26], [5.07, 0.3, 0.16], [7.1, 0.14, 0.1]], attack: 0.007, random, split: 0.02 });
  dust(sound, { low: 60, high: 520, level: 3.2, fall: 0.05, attack: 0.006, random });
  dust(sound, { low: 500, high: 2600, level: 0.8, fall: 0.03, attack: 0.004, at: 0.004, random });
  return yield* finish([sound], 0.2);
}

/** El silbido del cohete que sube: baja de a poco, tiembla, y se pierde. Dura lo que tarda en subir: justo después no suena nada. */
function* whistle(): Making {
  const random = dice(1501);
  const seconds = 0.94;
  const sound = silence(seconds);
  const [slow, quick, air] = [new Filter(7), new Filter(19), new Filter(3000, 5)];
  let phase = 0;
  for (let i = 0; i < sound.length; i++) {
    const t = i / RATE;
    const k = t / seconds;
    const freq = 3350 * (2260 / 3350) ** (k ** 0.8) * (1 + 0.09 * slow.step(random() * 2 - 1).low);
    phase += (TAU * freq) / RATE;
    if (i % 32 === 0) air.tune(freq, 5);
    const flutter = Math.max(0.1, 1 + 5.5 * quick.step(random() * 2 - 1).low);
    const tone = Math.sin(phase) + 0.22 * Math.sin(2 * phase + 1) + 0.07 * Math.sin(3 * phase);
    sound[i] = (tone * flutter + air.step(random() * 2 - 1).band * 0.9) * ease(t / 0.09) * (1 - k) ** 1.5;
  }
  return yield* finish([sound], 0.05);
}

/** El aire de la noche mientras la cámara baja: viene en ráfagas, cada una silba un poco más arriba, y crece hasta la puerta. */
function* air(): Making {
  const seconds = AIR.until - AIR.from;
  // Cada ráfaga: cuándo y con cuánta fuerza. Entre una y otra se pasa de a poco, y la última es la más fuerte: se corta ahí
  const random = dice(1601);
  const gusts: [at: number, force: number][] = [[0, 0.1]];
  while (gusts.at(-1)![0] < seconds - 3.2) gusts.push([gusts.at(-1)![0] + between(random, 0.7, 1.9), gusts.length % 2 ? between(random, 0.5, 0.9) : between(random, 0, 0.35)]);
  gusts.push([seconds - 1.3, 0.3], [seconds, 1], [seconds + 1, 1]);
  const gustAt = (t: number): number => {
    const next = gusts.findIndex(([at]) => at > t);
    const [[from, weak], [to, strong]] = [gusts[next - 1]!, gusts[next]!];
    return lerp(weak, strong, ease((t - from) / (to - from)));
  };
  const sides = [silence(seconds), silence(seconds)];
  for (const [s, side] of sides.entries()) {
    const own = dice(1602 + s);
    const [low, mouth, throat, leaves] = [new Filter(210), new Filter(480, 3), new Filter(900, 4), new Filter(2600)];
    let force = 0;
    for (let i = 0; i < side.length; i++) {
      const t = i / RATE;
      if (i % 64 === 0) {
        force = gustAt(t + 0.06 * s);
        const near = 1 + 0.3 * (t / seconds);
        mouth.tune(lerp(350, 640, force) * near, 2.6);
        throat.tune(lerp(760, 1420, force) * near, 3.4);
      }
      const noise = own() * 2 - 1;
      const blows = low.step(own() * 2 - 1).low * 1.1 + mouth.step(noise).band * lerp(0.3, 0.8, force) + throat.step(own() * 2 - 1).band * 0.42 * force + leaves.step(noise).high * 0.03 * force;
      side[i] = blows * lerp(0.4, 1, force) * decibels(lerp(-10, 0, t / seconds)) * ease(t / 2.5);
      if (i % BLOCK === 0) yield;
    }
  }
  return yield* finish(sides, 0.06);
}

// ---------- Todos ----------

const RECIPES: Record<SoundKind, (turn: number) => Making> = { glass, lamp, air, switch: lever, heart, boom, crackle, fuse, ratchet, lock, bell, hiss, mortar, whistle, knuckle, wood };

/** Empieza a hacer un sonido: se lo sigue de a pasos, con `next`, o de una vez, con `finishNow`. */
export const startSound = (kind: SoundKind, turn: number): Making => RECIPES[kind](turn);

/** Lo termina ya. */
export function finishNow(making: Making): Take {
  for (;;) {
    const { done, value } = making.next();
    if (done) return value;
  }
}

// ---------- La sala ----------

/** Lo que tarda en callarse cada parte de una sala, de lo grave a lo agudo, y cuándo llegan sus primeras paredes. */
const ROOMS = {
  small: { rings: [0.5, 0.52, 0.44, 0.34], seconds: 0.75, walls: [0.004, 0.03], count: 8 },
  big: { rings: [2.9, 2.3, 1.7, 1.05], seconds: 2.8, walls: [0.017, 0.092], count: 11 },
} as const;

/**
 * Cómo contesta una sala a una palmada: unas pocas paredes sueltas y, atrás, miles de rebotes que ya no se distinguen y se apagan
 * antes por lo agudo. Con la misma fuerza que la palmada, para que se pueda decir cuánta va.
 */
export function makeRoom(name: keyof typeof ROOMS): Take {
  const { rings, seconds, walls: [first, last], count } = ROOMS[name];
  return [0, 1].map((s) => {
    const random = dice((name === "big" ? 1801 : 1701) + s);
    const side = silence(seconds);
    const [one, two, three] = [new Filter(180, 0.6), new Filter(900, 0.6), new Filter(3600, 0.6)];
    const keeps = rings.map((ring) => Math.log(1000) / (ring * RATE));
    for (let i = 0; i < side.length; i++) {
      const noise = random() * 2 - 1;
      const lowest = one.step(noise).low;
      const low = two.step(noise).low;
      const middle = three.step(noise).low;
      const spread = ease((i / RATE - first) / (last - first));
      side[i] = spread * (lowest * 0.8 * Math.exp(-i * keeps[0]!) + (low - lowest) * Math.exp(-i * keeps[1]!) + (middle - low) * 0.8 * Math.exp(-i * keeps[2]!) + (noise - middle) * 0.42 * Math.exp(-i * keeps[3]!));
    }
    for (let i = 0; i < count; i++) {
      const at = lerp(first, last, (i + random()) / count);
      dust(side, { low: 200, high: lerp(6000, 2600, i / count), level: 5 * (1 - 0.6 * (i / count)) * (random() < 0.4 ? -1 : 1), fall: 0.0007, attack: 0.0003, at, random });
    }
    let power = 0;
    for (const value of side) power += value * value;
    const scale = 1 / Math.sqrt(power);
    const tail = 0.15 * RATE;
    for (let i = 0; i < side.length; i++) side[i]! *= scale * (i > side.length - tail ? ease((side.length - i) / tail) : 1);
    return side;
  });
}
