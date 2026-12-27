// De qué tamaño va un nombre para que llene su lugar: enorme si es corto, y nunca cortado si es largo.

/** El ancho de las letras de Bricolage 800, comparado con su tamaño. Medido: alcanza con cinco anchos. */
const WIDTHS: readonly (readonly [letters: RegExp, width: number])[] = [
  [/[ijlíIÍ.,:;!'’]/u, 0.25],
  [/[ftrJ1()-]/u, 0.39],
  [/[mwMW&@]/u, 0.88],
  [/\p{Lu}/u, 0.65],
];
const COMMON = 0.57, SPACE = 0.2;
/** Lo que las junta la hoja de estilos (big.css), y lo que mide cada renglón de alto. */
const TRACKING = -0.045, LINE = 0.9;

interface Room {
  /** El ancho y el alto que hay, en píxeles de un celular de 390. */
  width: number;
  height: number;
  /** Lo más grande que puede ser. */
  most: number;
  /** En cuántos renglones se puede repartir. */
  lines?: number;
}

const widthOf = (word: string): number => [...word].reduce((sum, letter) => sum + (WIDTHS.find(([letters]) => letters.test(letter))?.[1] ?? COMMON) + TRACKING, 0);

/** Lo que mide el renglón más largo cuando las palabras se reparten lo más parejo posible en esa cantidad de renglones. */
function widestLine(words: readonly number[], lines: number): number {
  if (lines <= 1 || words.length <= 1) return words.reduce((sum, width) => sum + width, 0) + (words.length - 1) * SPACE;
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
