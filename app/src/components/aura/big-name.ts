// De qué tamaño va un nombre para que llene su lugar: enorme si es corto, y nunca cortado si es largo.
import { emWidth } from "../../lib/em-width.ts";

/** La letra se ajusta sola al tamaño, y en el de un título es un poco más ancha que en el de la puerta, que es con el que se midió. */
const AT_TITLE_SIZE = 1.04;
/** Lo que mide cada renglón de alto (big.css). */
export const LINE = 0.9;

export interface Room {
  /** El ancho y el alto que hay, en píxeles de un celular de 390. */
  width: number;
  height: number;
  /** Lo más grande que puede ser. */
  most: number;
  /** En cuántos renglones se puede repartir. */
  lines?: number;
}
const MOST_LINES = 4;

/**
 * El lugar del nombre debajo de la brújula: el mismo mientras se espera y en la credencial. Son 350 de ancho, menos lo que hace falta para
 * que en un celular de 360 se corte igual que en uno de 390.
 */
export const NAME_ROOM = { width: 340, height: 104, most: 66 } as const satisfies Room;
/** Y en una pantalla ancha, al lado de la brújula. */
export const WIDE_ROOM: Room = { width: 570, height: 270, most: 136 };
/** La compu donde el nombre tiene ese ancho (de 50vw a 96vw). En una más angosta baja con ella, y los renglones son los mismos. */
export const WIDE = 1280;

const widthOf = (word: string): number => emWidth(word) * AT_TITLE_SIZE;
const wordsOf = (name: string): number[] => name.trim().split(/\s+/).map(widthOf);

/** Lo que mide cada renglón cuando las palabras se reparten lo más parejo posible en esa cantidad: así las reparte el navegador. */
function evenLines(words: readonly number[], lines: number): number[] {
  if (lines <= 1 || words.length <= 1) return [words.reduce((sum, width) => sum + width, 0) + (words.length - 1) * widthOf(" ")];
  const splits = words.slice(1).map((_, i) => [...evenLines(words.slice(0, i + 1), 1), ...evenLines(words.slice(i + 1), lines - 1)]);
  return splits.reduce((best, split) => (Math.max(...split) < Math.max(...best) ? split : best));
}

/** Los renglones que se ven con esa letra en ese ancho, y lo que mide cada uno. */
export function nameLines(name: string, size: number, width: number): number[] {
  const words = wordsOf(name);
  const ways = words.slice(0, MOST_LINES).map((_, i) => evenLines(words, i + 1).map((line) => line * size));
  return ways.find((lines) => Math.max(...lines) <= width) ?? ways.at(-1)!;
}

/** Una medida de un celular de 390 (o de otra pantalla): en una más angosta baja con el ancho. */
export const fluid = (px: number, screen = 390): string => `min(${px}px, ${((px / screen) * 100).toFixed(2)}vw)`;

/** El tamaño de la letra, en píxeles de un celular de 390: el más grande que entra, en uno o en varios renglones. */
export function nameSize(name: string, { width, height, most, lines = MOST_LINES }: Room): number {
  const words = wordsOf(name);
  const sizes = Array.from({ length: Math.min(lines, words.length) }, (_, i) => Math.min(width / Math.max(...evenLines(words, i + 1)), height / ((i + 1) * LINE)));
  // Un pelo menos, por si la letra todavía no llegó y se ve con otra.
  return Math.floor(Math.min(most, 0.97 * Math.max(...sizes)));
}
