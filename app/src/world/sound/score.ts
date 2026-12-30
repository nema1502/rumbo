// La partitura del sonido de la pared en la medianoche: qué suena, en qué segundo, con cuánta fuerza y de qué lado. Lee la de los
// fuegos (midnight-show.ts), así que cada golpe sigue a su luz: si un fuego se corre, su trueno se corre con él.
//
// Como ella, sale toda de cuántos segundos pasaron desde las doce: sin azar ni memoria. Es la misma en la pared y en "El día otra
// vez", y se prueba sin navegador. Cómo suena cada cosa está en kit.ts, y quién la toca, en player.ts.
import { DIGITS_AT, luck, needleTurns, NEEDLE_LOCKS, PEOPLE, SHOW, THUNDER, type Burst, type BurstKind } from "../midnight-show.ts";

/**
 * La copa que se golpea antes de un brindis; el foco que se apaga; el aire de afuera; la llave de luz de cada número y el corazón; el
 * trueno y sus chispas; la mecha de cada cifra; el trinquete de la aguja y el metal que se clava; la campana; el siseo de la cascada;
 * el mortero y el silbido del último cohete; y en "El día otra vez", los nudillos en la puerta y una tablilla por cada persona que entra.
 */
export type SoundKind =
  | "glass" | "lamp" | "air" | "switch" | "heart" | "boom" | "crackle" | "fuse" | "ratchet" | "lock" | "bell" | "hiss" | "mortar" | "whistle" | "knuckle" | "wood";

export interface Sound {
  /** Cuándo empieza, en segundos desde las doce. */
  at: number;
  kind: SoundKind;
  /** A cuánto llega su pico, en decibeles: cero es lo más fuerte que aguanta un parlante. */
  gain: number;
  /** De qué lado viene: -1, el izquierdo; 1, el derecho. */
  pan: number;
  /** Cuál de sus versiones: ningún golpe suena dos veces igual. */
  turn: number;
  /** A qué velocidad se la toca. Más rápido es más agudo y más corto. */
  rate: number;
  /** Hasta qué altura se oye, en hercios: lo que está lejos llega opaco. Infinity es entero. */
  clear: number;
  /** Cuánta sala lo acompaña, en decibeles contra el golpe, y qué tan grande es, de 0, una pieza, a 1, un teatro. */
  room: number;
  size: number;
}

type Details = Partial<Omit<Sound, "at" | "kind" | "gain">>;
const sound = (at: number, kind: SoundKind, gain: number, details: Details = {}): Sound => ({
  at, kind, gain, pan: 0, turn: 0, rate: 1, clear: Infinity, room: -Infinity, size: 0, ...details,
});

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, share: number): number => from + (to - from) * share;
const times = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

// ---------- Los silencios ----------

/** Cuándo se abre el último fuego, el que estalla cuando parecía que ya había terminado. */
const LAST_BURST = 37;
/**
 * Los dos silencios de la noche: antes de cada fuego grande no se oye nada, tampoco la cola de lo que venía sonando. El primero es de
 * la gente, que ahí grita. Termina con el trueno: la luz llega antes.
 */
export const SILENCES: readonly { from: number; until: number }[] = [
  { from: -0.5, until: THUNDER },
  { from: LAST_BURST, until: LAST_BURST + THUNDER },
];

/** Cuándo se apaga la última chispa: desde ahí la pared se calla toda la noche. */
export const SOUNDS_UNTIL = 43;

// ---------- Antes de las doce ----------

/** Una copa a los diez minutos, cuando ya se ve el reloj; dos a los cinco; y tres en el último: lo que hace cualquiera antes de un brindis. */
const TOASTS: readonly { at: number; hits: readonly number[]; gain: number }[] = [
  { at: -599.4, hits: [0], gain: -14 },
  { at: -300, hits: [0, 0.3], gain: -14 },
  { at: -60, hits: [0, 0.3, 0.62], gain: -12 },
];
/** La copa que contesta cuando alguien toca la pantalla: si se oyó, está todo listo. */
export const TOUCH: Sound = sound(0, "glass", -12, { room: -17, size: 0.15 });

const toasts = TOASTS.flatMap(({ at, hits, gain }) => hits.map((late, i) => sound(at + late, "glass", gain - (i === 1 ? 1.5 : 0), { turn: hits.length - 1 + i, room: -17, size: 0.15 })));

/** Desde qué lado se mira la isla (LIVE_TURN, en engine/view/shots.ts): así cada foco se oye de donde se apaga. */
export const SEEN_FROM = 0.42;
const LAMPS = 60;
/** Un tic por cada foco que se apaga: da la vuelta con él, y al principio nadie lo nota. En los últimos diez mandan los números. */
const lamps = times(LAMPS - 10, (i) =>
  sound(i - LAMPS, "lamp", lerp(-34, -18, i / (LAMPS - 11)), {
    pan: 0.6 * Math.sin(Math.PI - (i / LAMPS) * 2 * Math.PI - SEEN_FROM), turn: Math.floor(luck(i + 3) * 6), rate: 0.95 + 0.1 * luck(i + 60), room: -16, size: 0.35,
  }),
);

/** La cámara baja al puente con el aire de la noche en la cara. Al pasar la puerta se corta. */
export const AIR = { from: -30, until: -10.8 } as const;

/** Cada número es una llave de luz. La sala suena cada vez más grande: se van quedando solos. */
const SWITCH_LATE = 0.09;
const switches = times(10, (i) => sound(i - 10 + SWITCH_LATE, "switch", lerp(-14, -8, i / 9), { turn: i, room: lerp(-24, -8, i / 9), size: i / 9 }));

/** El corazón, entre número y número. En el tres y el dos se apura, y en el uno late una sola vez: la otra mitad cae en lo negro. */
const beatsOf = (i: number): readonly number[] => (i === 9 ? [0.42] : i >= 7 ? [0.32, 0.46, 0.7, 0.84] : [0.42, 0.62]);
const hearts = times(10, (i) =>
  beatsOf(i).map((late, n) => sound(i - 10 + late, "heart", lerp(-18, -10, i / 9) - (n % 2) * 3, { turn: n % 2, rate: 0.98 + 0.04 * luck(i * 4 + n), room: -20, size: i / 9 })),
).flat();

// ---------- Los fuegos ----------

/** Qué tan lejos se oyen, de 0 a 1: en el segundo acto la cámara se va atrás, y para el final vuelve. */
export function farAt(since: number): number {
  return clamp01((since - 14.4) / 7.6) * clamp01((30.3 - since) / 2.3);
}

/**
 * Si la noche tiene el plano en que la cámara mira la aguja desde el cielo. Hoy no: se queda entre la gente, así que los fuegos se oyen
 * encima. El día que lo tenga, mientras dura todo lo demás se oye ahogado, y la aguja suena como una ruleta que frena.
 */
export const HAS_SKY_SHOT = false;
/** Cuándo es ese plano, y hasta qué altura se oye lo demás, en hercios. */
const FROM_ABOVE = { from: 5.4, until: 9.1, clear: 900 };
const isFromAbove = (since: number): boolean => since >= FROM_ABOVE.from && since < FROM_ABOVE.until;
/** Cuánto menos, en decibeles: cada vez más, hasta que la aguja se clava. Ese segundo tiene que quedar casi vacío. */
const underAt = (since: number): number => (since < NEEDLE_LOCKS ? lerp(14, 24, clamp01((since - FROM_ABOVE.from) / 1.8)) : 14);

/** Cuánto después de su luz llega el trueno de un fuego: el grande, medio segundo; el que está lejos, un rato más. */
export const thunderOf = ({ at, size }: Burst): number => at + (THUNDER - 0.24) + 0.24 * size + 0.35 * farAt(at);

/** Lo que se oye del lado de su fuego. Uno que llegara de un solo parlante sonaría a error. */
const sideOf = (x: number): number => 0.55 * x;

/**
 * Cuáles de los truenos son de cada fuego, y con qué fuerza. Los dos grandes, el de las doce y el último, son solo de ellos, y pasan de
 * cero a propósito: la mesa los aplasta contra su techo, y por eso llenan la sala.
 */
const BOOMS: Record<BurstKind, { turns: readonly number[]; gain: number }> = {
  willow: { turns: [1, 2], gain: -1.5 },
  palm: { turns: [3, 4], gain: -2 },
  ball: { turns: [5, 6, 7], gain: -1 },
  ring: { turns: [8, 9], gain: -2 },
};
const FIRST_BOOM = { turn: 0, gain: 2.5 };
const LAST_BOOM = { turn: 10, gain: 2.5 };

const boomsOf = (hasSkyShot: boolean) => SHOW.map((burst, i): Sound => {
  const { at, kind, x, size } = burst;
  const heard = thunderOf(burst);
  if (at === 0) return sound(heard, "boom", FIRST_BOOM.gain, { turn: FIRST_BOOM.turn });
  if (at === LAST_BURST) return sound(heard, "boom", LAST_BOOM.gain, { turn: LAST_BOOM.turn });
  const { turns, gain } = BOOMS[kind];
  const nth = SHOW.slice(0, i).filter((other) => other.kind === kind).length;
  const far = farAt(at);
  const above = hasSkyShot && isFromAbove(heard);
  return sound(heard, "boom", gain - 12 * (1 - size) - 14 * far - (above ? underAt(heard) : 0), {
    pan: sideOf(x), turn: turns[nth % turns.length]!, rate: 0.94 + 0.12 * luck(i), clear: above ? FROM_ABOVE.clear : far > 0 ? 14_000 * (900 / 14_000) ** far : Infinity,
  });
});

/** Las chispas de un sauce tardan en caer hasta donde se las oye. Mientras se mira a la gente, no: se tiene que oír la sala. */
const CRACKLE_LATE = 1.4;
const isPeople = (since: number): boolean => since >= PEOPLE.from && since < PEOPLE.until;
const crackles = SHOW.filter(({ kind, at }) => kind === "willow" && !isPeople(at + CRACKLE_LATE)).map(({ at, x, size }, i) =>
  sound(at + CRACKLE_LATE, "crackle", -20 - 6 * (1 - size) - 14 * farAt(at), { pan: sideOf(x), turn: i % 3, rate: 0.96 + 0.08 * luck(i + 20), clear: farAt(at) > 0 ? 6500 : Infinity }),
);

// ---------- El año y la aguja ----------

/** Una mecha por cifra, de donde está escrita. */
const fuses = DIGITS_AT.map((at, i) => sound(at, "fuse", -20, { turn: i, pan: -0.45 + 0.3 * i, room: -18, size: 0.5 }));

/** La aguja suena como una ruleta: un diente cada tanto de vuelta. Se la oye desde que se la mira. */
const TEETH = 24;
/** El instante en que a la aguja le falta ese tanto de vuelta. Frena siempre, así que hay uno solo. */
function whenLeft(turns: number): number {
  let [early, late] = [0, NEEDLE_LOCKS];
  for (let i = 0; i < 40; i++) {
    const middle = (early + late) / 2;
    if (needleTurns(middle) > turns) early = middle;
    else late = middle;
  }
  return late;
}
const teeth = Math.floor(needleTurns(FROM_ABOVE.from) * TEETH);
const ratchet = times(teeth, (i) =>
  sound(whenLeft((teeth - i) / TEETH), "ratchet", lerp(-19, -13, i / Math.max(1, teeth - 1)), { turn: i, rate: 1.03 - 0.06 * luck(i + 7), pan: i % 2 ? 0.12 : -0.12, room: lerp(-20, -12, i / teeth), size: 0.8 }),
);
/** Se clava en el norte. */
const lock = sound(NEEDLE_LOCKS, "lock", -7, { room: -11, size: 0.9 });

// ---------- Las campanadas ----------

/** Doce, una cada tres segundos, para quien tenga uvas. La última queda sola en el falso final. */
export const TOLLS_AT: readonly number[] = times(12, (i) => THUNDER + 3 * i);
const bellsOf = (hasSkyShot: boolean) => TOLLS_AT.map((at, i) => {
  const above = hasSkyShot && isFromAbove(at);
  return sound(at, "bell", (above ? -30 : i === 11 ? -13 : -17.5) + luck(i + 40), { turn: i % 3, clear: above ? FROM_ABOVE.clear : Infinity, room: -14, size: 1 });
});

// ---------- La cascada y el último cohete ----------

const cascade = sound(21.5, "hiss", -34);
/** El último sube solo, en lo negro: un golpe hueco y un silbido que se pierde. */
const lastRise = SHOW.filter(({ at }) => at === LAST_BURST).flatMap(({ at, rise }) => [
  sound(at - rise, "mortar", -14, { room: -15, size: 0.8 }),
  sound(at - rise + 0.06, "whistle", -22, { room: -13, size: 0.9 }),
]);

// ---------- Todo junto ----------

/** La partitura entera, en orden, con el plano desde el cielo o sin él. */
export const compose = (hasSkyShot: boolean): readonly Sound[] => [
  ...toasts, ...lamps, sound(AIR.from, "air", -24), ...switches, ...hearts, ...boomsOf(hasSkyShot), ...crackles, ...fuses, ...(hasSkyShot ? ratchet : []), lock,
  ...bellsOf(hasSkyShot), cascade, ...lastRise,
].sort((a, b) => a.at - b.at);
const SCORE = compose(HAS_SKY_SHOT);

/** Lo que suena en la pantalla de quien pidió menos movimiento: ahí no estalla nada, así que no hay truenos. */
const QUIET: ReadonlySet<SoundKind> = new Set(["glass", "bell"]);

/** Todo lo que suena, en orden. */
export const soundsOf = (isStill = false): readonly Sound[] => (isStill ? SCORE.filter(({ kind }) => QUIET.has(kind)) : SCORE);

/** Lo que suena mientras "El día otra vez" se abre, en segundos desde que empieza: alguien golpea la puerta. */
export const OPENING_SOUNDS: readonly Sound[] = [sound(0.25, "knuckle", -13, { turn: 0, room: -20, size: 0.45 }), sound(0.52, "knuckle", -14, { turn: 1, room: -20, size: 0.45 })];

/** Cuántas tablillas hay, de la más grave a la más aguda. */
export const WOODS = 16;
/** La de quien entra: cada persona suena un paso más arriba que la anterior, y así el día se oye llenarse. */
export const personSound = (total: number): Sound => sound(0, "wood", -20, { turn: (total - 1) % WOODS, pan: total % 2 ? -0.2 : 0.2, room: -17, size: 0.4 });
