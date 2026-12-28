// De qué tamaño va un nombre para que llene su lugar: enorme si es corto, y nunca cortado si es largo.
import { emWidth } from "../../lib/em-width.ts";

/** La letra se ajusta sola al tamaño, y en el de un título es un poco más ancha que en el de la puerta, que es con el que se midió. */
const AT_TITLE_SIZE = 1.04;
/** Lo que mide cada renglón de alto (big.css). */
const LINE = 0.9;

interface Room {
  /** El ancho y el alto que hay, en píxeles de un celular de 390. */
  width: number;
  height: number;
  /** Lo más grande que puede ser. */
  most: number;
  /** En cuántos renglones se puede repartir. */
  lines?: number;
}

/** El lugar del nombre en una pantalla ancha, al lado de la brújula: el mismo mientras se espera y en la credencial. */
export const WIDE_ROOM: Room = { width: 570, height: 270, most: 136 };

const widthOf = (word: string): number => emWidth(word) * AT_TITLE_SIZE;

/** Lo que mide el renglón más largo cuando las palabras se reparten lo más parejo posible en esa cantidad de renglones. */
function widestLine(words: readonly number[], lines: number): number {
  if (lines <= 1 || words.length <= 1) return words.reduce((sum, width) => sum + width, 0) + (words.length - 1) * widthOf(" ");
  const cuts = Array.from({ length: words.length - 1 }, (_, i) => i + 1);
  return Math.min(...cuts.map((cut) => Math.max(widestLine(words.slice(0, cut), 1), widestLine(words.slice(cut), lines - 1))));
}

/** El tamaño de la letra, en píxeles de un celular de 390: el más grande que entra, en uno o en varios renglones. */
export function nameSize(name: string, { width, height, most, lines = 4 }: Room): number {
  const words = name.trim().split(/\s+/).map(widthOf);
  const sizes = Array.from({ length: Math.min(lines, words.length) }, (_, i) => Math.min(width / widestLine(words, i + 1), height / ((i + 1) * LINE)));
  // Un pelo menos, por si la letra todavía no llegó y se ve con otra.
  return Math.floor(Math.min(most, 0.97 * Math.max(...sizes)));
}
