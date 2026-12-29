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

/** El medio de la credencial, donde va el número de llegada. */
export interface Middle {
  /** El centro de lo que tiene atrás, su radio, y desde dónde empiezan los aros del dial. */
  y: number;
  disc: number;
  rings: number;
  /** El centro del número. */
  number: number;
  /** Lo que se lee arriba de él: dónde empieza, contado desde el borde, y de qué tamaño va. */
  lead: { top: number; size: number };
  /** Con tres cifras, de qué tamaño va. */
  three: number;
}
export const DIAL: Middle = { y: -47, disc: 93, rings: 118, number: -58, lead: { top: 86, size: 24 }, three: 146 };
/** En la negra es un eclipse, y tan grande que entra todo: la frase se lee sobre lo negro, y el número no lo tapa. */
export const ECLIPSE: Middle = { y: -52, disc: 128, rings: 150, number: -46, lead: { top: 98, size: 22 }, three: 165 };
/** Con el nombre del evento en tres renglones baja un poco: su borde encendido no pasa por atrás de las letras. */
export const LOW_ECLIPSE: Middle = { ...ECLIPSE, y: -43, number: -39, lead: { top: 105, size: 22 } };

/** De qué tamaño va el número: lo más grande que entra. */
export const numberSize = (digits: number, { three }: Middle): number => (digits > 3 ? 112 : digits > 2 ? three : 200);

/** La persona, parada adelante de la isla: cuánto mide de ancho y dónde pisa. Va del papel del nombre al pie del número, sin taparlo. */
export const PERSON = { width: 136, feet: 221 } as const;
/** Desde dónde puede empezar su cabeza. */
const UNDER_NUMBER = 25;
/** Con el nombre en dos renglones, o con lo que hace abajo, su papel es más alto: pisa más arriba y va un poco más chica. */
export function standing(lines: number, hasRole: boolean): { width: number; feet: number } {
  const feet = PERSON.feet - (lines - 1) * 17 - (hasRole ? 18 : 0);
  return { feet, width: (PERSON.width * (feet - UNDER_NUMBER)) / (PERSON.feet - UNDER_NUMBER) };
}

/** El medio del aro que la rodea, contado desde el borde de la credencial. */
export const HOOP = 17.5;
/** La aguja asoma por dos esquinas: para dónde apunta, en grados, y cuánto mide de punta a punta y de ancho. */
export const NEEDLE = { turn: 25, length: 412, width: 132 } as const;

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

/** El lugar del nombre del evento, arriba a la izquierda, y lo que puede bajar antes de tocar lo que va sobre el número. */
const EVENT_ROOM = 172;
const [EVENT_SIZE, THREE_LINES] = [22, 19];
/** `emWidth` cuenta las letras más apretadas de lo que van acá. */
const LOOSE = 0.025;

/** El nombre del evento, entero y lo más grande que entre: en uno o dos renglones, o en tres más chicos. */
export function eventOnCard(name: string): { lines: string[]; size: number } {
  const words = name.trim().split(/\s+/);
  const wide = (line: string) => emWidth(line) + line.length * LOOSE;
  const cuts = (count: number, rest: readonly string[]): string[][] =>
    count === 1 ? [[rest.join(" ")]] : rest.slice(1).flatMap((_, i) => cuts(count - 1, rest.slice(i + 1)).map((lines) => [rest.slice(0, i + 1).join(" "), ...lines]));
  const fits = [1, 2, 3].flatMap((count) =>
    cuts(count, words).map((lines) => ({ lines, size: Math.floor(10 * Math.min(count === 3 ? THREE_LINES : EVENT_SIZE, EVENT_ROOM / Math.max(...lines.map(wide)))) / 10 })),
  );
  // Con menos renglones primero: a igual tamaño gana el de menos, y entre esos el más parejo
  return fits.sort((a, b) => b.size - a.size || a.lines.length - b.lines.length || Math.max(...a.lines.map(wide)) - Math.max(...b.lines.map(wide)))[0]!;
}

/** El sello de haber estado, a caballo del borde de la izquierda y encima del papel del nombre: cuánto mide, dónde va su centro, contado desde el borde, y cuánto queda torcido. */
export const SEAL = { size: 138, x: 4, tilt: -9 } as const;

/** Hasta dónde sube el papel del nombre desde el borde de abajo: el sello va encima, sin taparlo. */
export const plateTop = (lines: number, hasRole: boolean): number => 18 + (lines - 1) * 24 + (hasRole ? 18 : 0);
