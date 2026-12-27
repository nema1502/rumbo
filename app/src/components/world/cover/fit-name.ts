// De qué tamaño va el nombre de un evento en su imagen, y dónde se parte: con la letra más grande que entre, en renglones parejos
// y sin cortar una palabra. Quien arma la imagen no deja medir antes de dibujar, así que se cuenta con lo que ocupa en promedio
// cada letra.

const SIZES = [148, 132, 118, 104, 92, 80, 70, 60, 52, 44] as const;
/** Lo que ocupa una letra de Bricolage a 800, en partes de su tamaño, con un poco de margen: hay nombres con muchas emes. */
const LETTER_WIDTH = 0.57;

export interface FittedName {
  size: number;
  lines: string[];
}

const longest = (lines: readonly string[]): number => Math.max(...lines.map(({ length }) => length));

/** Las palabras en tantos renglones, lo más parejos que se pueda: "Meetup / La Paz", y no "Meetup La / Paz". */
function split(words: readonly string[], count: number): string[] {
  if (count === 1) return [words.join(" ")];
  const cuts = Array.from({ length: words.length - count + 1 }, (_, i) => [words.slice(0, i + 1).join(" "), ...split(words.slice(i + 1), count - 1)]);
  return cuts.reduce((best, cut) => (longest(cut) < longest(best) ? cut : best));
}

export function fitName(name: string, room: { width: number; height: number }): FittedName {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length === 0) return { size: SIZES[0], lines: [] };
  for (const size of SIZES) {
    const letters = room.width / (size * LETTER_WIDTH);
    for (let count = 1; count <= Math.min(words.length, Math.floor(room.height / size)); count++) {
      const lines = split(words, count);
      if (longest(lines) <= letters) return { size, lines };
    }
  }
  // Ni con la más chica: va entero igual, en los renglones que hagan falta.
  return { size: SIZES.at(-1)!, lines: split(words, Math.min(words.length, 6)) };
}
