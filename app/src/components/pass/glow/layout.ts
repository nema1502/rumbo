// Las medidas de la credencial del final, en trescientosavos de su ancho. Las comparten la página (glow.css), la luz (glow.ts), el
// marco quieto (GlowFrame.tsx) y la imagen para compartir (story.ts): por eso las cuatro muestran lo mismo.
import { emWidth } from "../../../lib/em-width.ts";
import { VIEW } from "../../../world/flat/view.ts";

export const CARD = { width: 300, height: 508, round: 30 } as const;

/** Un rectángulo contado desde el centro de la credencial. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const ISLE_WIDTH = 336;
const ISLE_HEIGHT = (ISLE_WIDTH * VIEW.height) / VIEW.width;
/** La isla es más ancha que la credencial, y se le sale un poco por abajo. */
export const ISLE: Box = { x: -ISLE_WIDTH / 2, y: CARD.height / 2 + 15 - ISLE_HEIGHT, width: ISLE_WIDTH, height: ISLE_HEIGHT };

/** El centro del número, y de qué tamaño va: lo más grande que entra. */
export const NUMBER_Y = -58;
export const numberSize = (digits: number): number => (digits > 3 ? 112 : digits > 2 ? 146 : 200);

/** La persona, parada adelante de la isla: cuánto mide de ancho y dónde pisa. */
export const PERSON = { width: 108, feet: 192 } as const;

/** El medio del aro que la rodea, contado desde el borde de la credencial. */
export const HOOP = 17.5;
/** La aguja asoma por dos esquinas: para dónde apunta, en grados, y cuánto mide de punta a punta y de ancho. */
export const NEEDLE = { turn: 25, length: 412, width: 132 } as const;

/** El nombre del evento, arriba a la izquierda: el lugar que tiene al lado de la hora, y con cada tamaño, hasta cuántos renglones entran antes de lo que se lee sobre el número. */
const EVENT_ROOM = 172;
const EVENT_SIZES = [[22, 2], [18, 3], [15, 4]] as const;

function wrapped(text: string, most: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const longer = lines.length > 0 ? `${lines.at(-1)} ${word}` : word;
    if (lines.length > 0 && emWidth(longer) <= most) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** Un nombre largo va más chico, y entero. */
export function eventOnCard(name: string): { lines: string[]; size: number } {
  const fits = EVENT_SIZES.map(([size, most]) => ({ size, most, lines: wrapped(name, EVENT_ROOM / size) }));
  return fits.find(({ lines, most }) => lines.length <= most) ?? fits.at(-1)!;
}

/** Con más letras que estas, un nombre va en dos renglones. */
const ONE_LINE = 22;
/** El lugar que tiene el nombre. */
const NAME_ROOM = 262;

/** El nombre en su papel: un renglón, o dos parejos, y de qué tamaño para que entre. */
export function nameOnPlate(name: string): { lines: string[]; size: number } {
  const middle = name.length / 2;
  const spaces = [...name].flatMap((letter, i) => (letter === " " ? [i] : [])).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  const cut = name.length > ONE_LINE ? spaces[0] : undefined;
  const lines = cut === undefined ? [name] : [name.slice(0, cut), name.slice(cut + 1)];
  return { lines, size: Math.min(lines.length > 1 ? 23 : 30, Math.floor(NAME_ROOM / Math.max(...lines.map(emWidth)))) };
}
