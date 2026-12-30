// El riel: por dónde va la cámara la noche de fin de año, plano por plano, como en la planilla de un rodaje. Acá hay datos y
// cuentas, y nada más: en qué segundo pasa por cada punto, hacia dónde mira, con qué lente y cuánta luz lleva. Adentro de un
// plano se mueve sin esquinas; de un plano a otro, corta.
//
// La isla entera se mira desde arriba, y de eso se ocupa el director (director.ts), que sigue andando abajo sin enterarse. El riel le
// gana según su peso, de 0 a 1: así, una grúa es un peso que sube o que baja (camera.ts).
import { HUSH, THUNDER } from "../../midnight-show.ts";
import { clamp, lerp, smoothstep, type Point3 } from "../kit/math.ts";

type Spot = readonly [x: number, y: number, z: number];

/** Por dónde pasa en un segundo. */
interface Key {
  at: number;
  eye: Spot;
  /** El punto que mira. */
  look: Spot;
  /** La lente: cuántos grados entran a lo alto de la pantalla. */
  lens: number;
  /** Cuánto le gana al director. Donde falta va de un punto que lo diga al otro, y si no lo dice ninguno, le gana del todo. */
  weight?: number;
  /** Cuánta luz queda en la isla, sin contar la de los fuegos. */
  base: number;
  /** Qué parte queda de la que viene de todos lados: con poca, quien está de espaldas a la luz es una silueta. */
  fill: number;
  /** Cuánto se enciende el filo de lo que está a contraluz. */
  edge: number;
  /** Cuánto está entre la gente, de 0 a 1: de ahí adentro no hay más luz que la de atrás, y el año va más bajo. Si falta, del todo. */
  among?: number;
}

interface Take {
  keys: readonly Key[];
  /** El último tramo lo hace cada vez más rápido, y no frena: corta en plena carrera. */
  isRush?: boolean;
  /** Cada segundo pega un número: la luz sale de él (hitAt). */
  hasBeats?: boolean;
  /** Desde el cielo y derecho para abajo: el año y el saludo, de canto, serían una raya. */
  isAbove?: boolean;
}

/** Lo que se ve en un celular parado: más alto y mucho más angosto, así que la lente se abre y mira un poco más arriba. */
const PHONE = { aspect: 0.95, lens: 76, higher: 1.6, above: 46 };

/** Un paso atrás de la ronda y a la altura de la cintura: desde ahí se mira casi toda la noche. */
const BEHIND: Spot = [0.2, 1, 8.6];
const TO_THE_NUMBER: Spot = [0.1, 4.85, -4];

/** Desde el cielo, a esa distancia y corrida hacia el norte, que es donde se clava la aguja. No justo a plomo: la cámara no sabría para dónde queda arriba. */
const above = (distance: number, north: number): Pick<Key, "eye" | "look"> => ({
  eye: [0, 0.6 + distance * Math.sin(1.5), north + distance * Math.cos(1.5)],
  look: [0, 0.6, north],
});

/** Vuela por afuera: de qué lado de la isla está, a cuánto del medio, a qué altura, y a qué altura mira. */
const flight = (turn: number, distance: number, height: number, looks: number): Key & { among: 0 } => ({
  at: 0,
  eye: [Math.sin(turn) * distance, height, Math.cos(turn) * distance],
  look: [0, looks, 0],
  lens: 46,
  base: 0.26,
  fill: 1,
  edge: 0.4,
  among: 0,
});

/** La foto de grupo, y la cámara despega de entre la gente: recién ahí se ve el mundo entero. */
const GROUP_PICTURE: readonly Key[] = [
  { at: 9.1, eye: [-0.7, 1, 8.7], look: [0, 3.9, 0], lens: 62, base: 0.16, fill: 0.14, edge: 1.5 },
  { at: 13.4, eye: [0.7, 1, 8.7], look: [0, 3.9, 0], lens: 62, base: 0.16, fill: 0.14, edge: 1.5 },
  { at: 14.4, eye: [1.6, 5.2, 9.3], look: [0, 4.9, 0], lens: 60, weight: 1, base: 0.2, fill: 0.4, edge: 0.9 },
];

/**
 * Y ya no para. Sale por arriba del aro, da la vuelta por afuera mientras la cascada cae para este lado, y cuando queda frente al puente se larga
 * hacia la puerta: el corte que sigue es del otro lado.
 */
const ALL_AROUND: Take = {
  isRush: true,
  keys: [
    ...GROUP_PICTURE,
    { at: 15.8, eye: [4.6, 12.4, 18], look: [0, 7.4, 0], lens: 54, base: 0.26, fill: 0.8, edge: 0.4, among: 0.35 },
    { ...flight(0.56, 35, 11, 6.8), at: 18, lens: 48 },
    { ...flight(0.52, 38, 6.8, 6.4), at: 20.8 },
    { ...flight(0.3, 37.5, 4.8, 6.2), at: 24.4 },
    { ...flight(0.06, 36, 4.6, 6.2), at: 27.9 },
    { ...flight(0, 25, 4, 5.8), at: 30.3 },
  ],
};

/** En una pantalla parada el aro no entra a lo ancho: ahí sube hasta la toma general, y de ahí lo mira caer. */
const STRAIGHT_UP: Take = {
  keys: [
    ...GROUP_PICTURE,
    { at: 15.6, eye: [4.6, 12, 17], look: [0, 7.4, 0], lens: 52, base: 0.3, fill: 0.8, edge: 0.4 },
    { at: 17.2, eye: [6, 15, 22], look: [0, 5, 0], lens: 40, weight: 0, base: 0.38, fill: 1, edge: 0.25 },
  ],
};

const TAKES: readonly Take[] = [
  {
    // Baja de la toma general, se detiene un instante frente al puente, lo recorre a la altura de una persona y cruza la puerta
    keys: [
      { at: -30, eye: [0, 3.1, 27], look: [0, 2.6, 0], lens: 40, weight: 0, base: 0.7, fill: 0.8, edge: 0 },
      { at: -17, eye: [0, 3.1, 27], look: [0, 2.6, 0], lens: 40, weight: 1, base: 0.7, fill: 0.8, edge: 0.2 },
      { at: -15.7, eye: [0, 3.05, 24.6], look: [0, 2.6, 0], lens: 41.2, base: 0.68, fill: 0.74, edge: 0.25 },
      { at: -13.4, eye: [0, 2.75, 17.2], look: [0, 2.9, 0], lens: 46, base: 0.58, fill: 0.5, edge: 0.4 },
      { at: -11.4, eye: [0, 1.75, 11], look: [0, 3.4, -2], lens: 52, base: 0.48, fill: 0.28, edge: 0.6 },
      { at: -10, eye: BEHIND, look: TO_THE_NUMBER, lens: 56, base: 0.45, fill: 0.12, edge: 0.6 },
    ],
  },
  {
    // Los últimos diez. Quieta hasta el tres, y de ahí se acerca cada vez más rápido
    hasBeats: true,
    isRush: true,
    keys: [
      { at: -10, eye: BEHIND, look: TO_THE_NUMBER, lens: 56, base: 0.28, fill: 0.12, edge: 0.6 },
      { at: -3, eye: BEHIND, look: TO_THE_NUMBER, lens: 56, base: 0.28, fill: 0.12, edge: 0.6 },
      { at: -0.5, eye: [0.2, 1, 7.7], look: TO_THE_NUMBER, lens: 50, base: 0, fill: 0.12, edge: 0.4 },
    ],
  },
  {
    // Las doce: clavada hasta que llega el trueno, y después un paso adelante, mirando cada vez más arriba
    keys: [
      { at: -0.5, eye: BEHIND, look: [0, 5.34, -4], lens: 56, base: 0.14, fill: 0.14, edge: 0.4 },
      { at: 0.5, eye: BEHIND, look: [0, 5.34, -4], lens: 56, base: 0.14, fill: 0.14, edge: 0.4 },
      { at: 5.4, eye: [0.2, 1, 8.3], look: [0, 5.97, -4], lens: 58, base: 0.14, fill: 0.14, edge: 0.8 },
    ],
  },
  {
    // La isla desde el cielo, exacta, como una brújula: la aguja hace lo que le falta de vuelta y se clava en el norte
    isAbove: true,
    keys: [
      { at: 5.4, ...above(106, 0), lens: 26, base: 0.42, fill: 0.7, edge: 0.2 },
      { at: 9.1, ...above(98, -1.3), lens: 26, base: 0.42, fill: 0.7, edge: 0.2 },
    ],
  },
  ALL_AROUND,
  {
    // Otra vez adentro: los diez que se apuran, sobre las cabezas. Cuando se apagan, la mirada baja a la gente a oscuras, se queda quieta y parece
    // que terminó.
    // Con el último trueno mira otra vez para arriba, y se va por donde se fue la primera vez.
    keys: [
      { at: 30.3, eye: BEHIND, look: [0, 6.6, -4], lens: 62, base: 0.14, fill: 0.14, edge: 0.4 },
      { at: 34.2, eye: BEHIND, look: [0, 6.6, -4], lens: 62, base: 0.14, fill: 0.14, edge: 0.4 },
      { at: 35.7, eye: BEHIND, look: [0, 5.1, -4], lens: 58, base: 0.05, fill: 0.14, edge: 1.1 },
      { at: 37.5, eye: BEHIND, look: [0, 5.1, -4], lens: 58, base: 0.05, fill: 0.14, edge: 1.1 },
      { at: 38.6, eye: BEHIND, look: [0, 5.7, -3], lens: 60, weight: 1, base: 0.14, fill: 0.14, edge: 0.8 },
      { at: 39.7, eye: [0.7, 6.8, 8.3], look: [0, 5.6, -1], lens: 60, base: 0.24, fill: 0.4, edge: 0.6 },
      { at: 41, eye: [4.2, 13.4, 17.5], look: [0, 6, 0], lens: 50, base: 0.5, fill: 0.75, edge: 0.3 },
      { at: 43, eye: [6, 18, 26], look: [0, 3, 0], lens: 38, weight: 0, base: 1, fill: 1, edge: 0 },
    ],
  },
];

const PHONE_TAKES = TAKES.map((take) => (take === ALL_AROUND ? STRAIGHT_UP : take));

/** Dónde está la cámara, qué mira y con cuánta luz. */
export interface RailView {
  eye: Point3;
  look: Point3;
  lens: number;
  /** Cuánto le gana al director, de 0 a 1. */
  weight: number;
  base: number;
  fill: number;
  edge: number;
  /** El golpe de luz del número que pega en este segundo, de 0 a 1. */
  hit: number;
  /** Es la isla mirada desde el cielo: no está entre la gente. */
  isAbove: boolean;
  /** Cuánto está entre la gente, de 0 a 1. */
  among: number;
}

interface RailOptions {
  /** Cuántas veces entra el alto de la pantalla en su ancho. */
  aspect: number;
  /** Sin nadie adentro no hay atrás de quién pararse. */
  hasPeople: boolean;
  /** La persona pidió menos movimiento: no hay viaje. Queda una sola foto desde adentro, la de los últimos diez, y los fuegos se ven de lejos. */
  still: boolean;
}

/** Null es que en ese segundo manda el director. */
export function railAt(since: number, { aspect, hasPeople, still }: RailOptions): RailView | null {
  if (!hasPeople || (still && (since < -10 || since >= 0))) return null;
  const isPhone = aspect < PHONE.aspect;
  const take = (isPhone ? PHONE_TAKES : TAKES).find(({ keys }) => since >= keys[0]!.at && since < keys.at(-1)!.at);
  if (!take) return null;
  const read = (of: (key: Key) => number): number => valueAt(take, since, of);
  const weighed = take.keys.filter(({ weight }) => weight !== undefined);
  const point = (of: (key: Key) => Spot): Point3 => ({ x: read((key) => of(key)[0]), y: read((key) => of(key)[1]), z: read((key) => of(key)[2]) });
  const view = {
    eye: point((key) => key.eye),
    look: point((key) => key.look),
    lens: read((key) => key.lens),
    weight: weighed.length > 1 ? valueAt({ keys: weighed }, since, (key) => key.weight!) : 1,
    base: take.hasBeats ? floorAt(since) : read((key) => key.base),
    fill: read((key) => key.fill),
    edge: read((key) => key.edge),
    hit: take.hasBeats ? hitAt(since) : 0,
    isAbove: take.isAbove ?? false,
    among: take.isAbove ? 0 : read((key) => key.among ?? 1),
  };
  if (!isPhone) return view;
  return view.isAbove ? { ...view, lens: PHONE.above } : onPhone(view);
}

/** Afuera la pantalla parada no cambia nada. Adentro, la lente se abre para que entren más personas. */
function onPhone(view: RailView): RailView {
  const inside = clamp((view.lens - 40) / 16, 0, 1);
  const { look, lens } = view;
  return { ...view, look: { ...look, y: look.y + PHONE.higher * inside }, lens: lerp(lens, Math.max(lens, PHONE.lens), inside) };
}

// ---------- Lo que se corre del cuadro ----------

/** Un cambio: desde cuándo y hasta cuándo. Con los dos iguales, es de golpe. */
type Change = readonly [from: number, until: number];

/** Las bandas del cine: se cierran cuando se mira a la gente y se abren con el cielo. En un corte cambian en el mismo cuadro que la cámara. */
const BANDS: readonly { closes: Change; opens: Change }[] = [
  { closes: [-17, -13.4], opens: [-0.5, -0.5] },
  { closes: [9.1, 9.1], opens: [12.4, 13.1] },
  { closes: [34.5, 35.6], opens: [37, 37.12] },
];

const passed = ([from, until]: Change, since: number): number => (from === until ? Number(since >= from) : smoothstep(from, until, since));

/** Cuánto están cerradas, de 0 a 1. */
export const bandsAt = (since: number): number => Math.max(...BANDS.map(({ closes, opens }) => passed(closes, since) - passed(opens, since)));

/** Cuándo se despeja la plaza: los puestos quedarían entre la gente y la luz, y en la foto de grupo se llevarían la mirada. */
const CLEARED: readonly Change[] = [[-10, 5.4], [9.1, 13.4], [30.3, 38.6]];
export const isClearedAt = (since: number): boolean => CLEARED.some(([from, until]) => since >= from && since < until);

/** Cuándo se contiene la respiración: a oscuras, y cuando parece que terminó. Nadie se mueve hasta que llega el trueno. */
const HELD: readonly Change[] = [[-0.5, THUNDER], [HUSH.from, HUSH.until]];
export const isHeldAt = (since: number): boolean => HELD.some(([from, until]) => since >= from && since < until);

// ---------- De un punto a otro ----------

/** Pasa por cada punto sin esquinas y sin pasarse de largo: si se pasara, al despegar primero se hundiría en el piso. */
function valueAt({ keys, isRush }: Take, since: number, of: (key: Key) => number): number {
  const ahead = keys.findIndex(({ at }) => at > since);
  const next = ahead === -1 ? keys.length - 1 : Math.max(1, ahead);
  const [from, to] = [keys[next - 1]!, keys[next]!];
  const span = to.at - from.at;
  const share = clamp((since - from.at) / span, 0, 1);
  const rise = of(to) - of(from);
  if (rise === 0) return of(to);
  const isLast = next === keys.length - 1;
  const leaving = paceAt(keys, next - 1, of) * span;
  const arriving = isLast && isRush ? rise * 3 : paceAt(keys, next, of) * span;
  const [two, three] = [share * share, share ** 3];
  return of(from) + (three - 2 * two + share) * leaving + (3 * two - 2 * three) * rise + (three - two) * arriving;
}

/** A qué velocidad pasa por un punto: quieta en las puntas y donde se da vuelta, y si no, entre la que traía y la que lleva después. */
function paceAt(keys: readonly Key[], index: number, of: (key: Key) => number): number {
  const [before, here, after] = [keys[index - 1], keys[index]!, keys[index + 1]];
  if (!before || !after) return 0;
  const [spanIn, spanOut] = [here.at - before.at, after.at - here.at];
  const [slopeIn, slopeOut] = [(of(here) - of(before)) / spanIn, (of(after) - of(here)) / spanOut];
  if (slopeIn * slopeOut <= 0) return 0;
  const pace = (slopeIn * spanOut + slopeOut * spanIn) / (spanIn + spanOut);
  // Más rápido que esto, se pasaría de largo.
  const most = 3 * Math.min(Math.abs(slopeIn), Math.abs(slopeOut));
  return clamp(pace, -most, most);
}

// ---------- La luz del número ----------

/** Cuánto queda prendido entre un número y otro: en los tres últimos, casi nada, y en el uno, nada. */
function floorAt(since: number): number {
  if (since < -3) return 0.28;
  return since < -2 ? 0.1 : since < -1 ? 0.04 : 0;
}

/** Cada número pega un golpe de luz: sube de una, afloja mientras se lo mira y se apaga antes del que sigue. El uno, con la mitad de fuerza. */
export function hitAt(since: number): number {
  if (since < -10 || since >= 0) return 0;
  const age = since - Math.floor(since);
  const number = -Math.floor(since);
  return shownAt(since) * lerp(1, 0.28, clamp((age - 0.09) / 0.42, 0, 1)) * lerp(0.5, 1, (number - 1) / 9);
}

/** Cuánto se ve el número en ese instante, de 0 a 1: lo mismo que hace la hoja de estilos (mid-lit, en midnight.css). */
export function shownAt(since: number): number {
  if (since < -10 || since >= -0.5) return 0;
  const age = since - Math.floor(since);
  return Math.min(1, age / 0.09) * clamp((1 - age) / 0.18, 0, 1);
}
