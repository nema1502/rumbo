// Cuánto ocupa un texto con la letra de los títulos, sin medir la pantalla. Con esto un nombre sale tan grande como entre y ya está
// bien en el primer cuadro, que en la puerta es el único que importa: medir obligaría a dibujarlo dos veces. Quien lo dibuja
// divide el ancho que tiene por este número: font-size: calc(ancho / var(--wide)). Es la única medida de las letras: el tamaño de los
// nombres y los títulos (scene/big-name.ts) sale de acá.

/** Lo que ocupa cada letra de Bricolage Grotesque 800, en partes de su cuerpo. Medidas en Chrome, a 100 px. */
const WIDTHS: readonly (readonly [width: number, letters: string])[] = [
  [0.2, " "], [0.25, "ijlI.,:;!¡()/|'’‘"], [0.32, "J1-"], [0.4, "frt?¿\"“”«»*°ºª"], [0.52, "szFLT7–+="], [0.56, "aceghknuvxyEZ235$"], [0.59, "bdopqPSY069"],
  [0.64, "BCDHKRUVX48#"], [0.69, "AGNOQ&€"], [0.82, "wM—…"], [0.86, "m"], [0.93, "W@%"],
];
/** Otra escritura, o un dibujo: ocupan el cuerpo entero. */
const ANY_OTHER = 1;
/** Los títulos van apretados: es el letter-spacing con el que se dibuja. */
const TRACKING = -0.045;

const WIDTH_OF = new Map(WIDTHS.flatMap(([width, letters]) => [...letters].map((letter) => [letter, width] as const)));

/** El ancho de un texto en un renglón. Los acentos y la virgulilla no ocupan. */
export function emWidth(text: string): number {
  const letters = [...text.normalize("NFD").replace(/\p{M}/gu, "")];
  return letters.reduce((total, letter) => total + (WIDTH_OF.get(letter) ?? ANY_OTHER) + TRACKING, 0);
}

/** El ancho de su palabra más larga: a ese tamaño entran todas, aunque sea una por renglón. */
export const widestWord = (text: string): number => Math.max(...text.trim().split(/\s+/).map(emWidth));

/** Lo que se dice en voz alta en la fila. */
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? "";
