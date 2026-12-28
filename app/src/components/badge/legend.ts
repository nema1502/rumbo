// El nombre del evento, grabado en el aro de la medalla: qué letras van y para dónde mira cada una. De cerca se lee, y de lejos es textura
// de moneda. Lo que no entra, o está escrito con letras que acá no hay, no se corta: va la fecha, y si no las marcas del aro.
import { DIGITS } from "./digits.ts";
import { ACCENT_MARKS, LETTERS } from "./letters.ts";

/** Sobre qué radio se apoyan las letras, en las medidas de Medal.tsx, y a cuánto se las achica: miden 66 de alto. */
const FLOOR = 79;
const [BIGGEST, SMALLEST] = [0.126, 0.104];
/** El arco de arriba a la izquierda: su medio, y cuánto se lo puede llenar antes de tocar la aguja. En grados. */
const MIDDLE = -32;
const ROOM = 110;
/** El aire entre letras, y lo que mide un espacio, en las medidas de las letras. */
const [AIR, SPACE] = [7, 22];
/** Un acento de minúscula, subido hasta la mayúscula. La cedilla va abajo, y se queda. */
const RAISE = 14;
const CEDILLA = "\u0327";

export interface Cut {
  path: string;
  /** Para dónde mira la letra, en grados desde arriba. */
  turn: number;
  /** Su lugar una vez girada. */
  x: number;
  y: number;
}

export interface Legend {
  cuts: Cut[];
  scale: number;
  /** De dónde a dónde llega, en grados. */
  from: number;
  to: number;
}

const perDegree = (FLOOR * Math.PI) / 180;

export function engrave(text: string): Legend | null {
  const letters = [...text.trim().toUpperCase().replace(/\s+/g, " ").replace(/[’‘]/g, "'").replace(/[–—]/g, "-").normalize("NFC")];
  const shapes = letters.map((letter) => {
    const [base = "", ...marks] = letter.normalize("NFD");
    if (letter === " ") return { wide: SPACE, base: "", marks: [] };
    const shape = LETTERS[base] ?? DIGITS[base];
    return shape && marks.every((mark) => mark in ACCENT_MARKS) ? { wide: shape.wide, base: shape.path, marks } : null;
  });
  if (shapes.length === 0 || !shapes.every((shape) => shape !== null)) return null;
  const wide = shapes.reduce((sum, shape) => sum + shape.wide + AIR, -AIR);
  const scale = Math.min(BIGGEST, (ROOM * perDegree) / wide);
  if (scale < SMALLEST) return null;

  const spread = (wide * scale) / perDegree;
  const from = MIDDLE - spread / 2;
  let along = 0;
  const cuts = shapes.flatMap((shape) => {
    const turn = from + ((along + shape.wide / 2) * scale) / perDegree;
    along += shape.wide + AIR;
    if (!shape.base) return [];
    const marks = shape.marks.map((mark) => ({ path: ACCENT_MARKS[mark]!, turn, x: 0, y: mark === CEDILLA ? 0 : -RAISE }));
    return [{ path: shape.base, turn, x: -shape.wide / 2, y: 0 }, ...marks];
  });
  return { cuts, scale, from, to: from + spread };
}

/** El primero de esos textos que entra. */
export const legendOf = (...texts: readonly (string | null | undefined)[]): string | null => texts.find((text) => text && engrave(text)) ?? null;

/** Dónde se apoya el piso de las letras. */
export const LEGEND_FLOOR = FLOOR;
