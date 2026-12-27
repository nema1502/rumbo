// Lo que se dibuja en un lienzo y se pone en la isla: el letrero de la puerta, la pantalla, la bandera, las burbujas.
import { CanvasTexture, SRGBColorSpace } from "three";

export type Painter = (context: CanvasRenderingContext2D, width: number, height: number) => void;

export class Board {
  readonly texture: CanvasTexture;
  private readonly context: CanvasRenderingContext2D;

  constructor(width: number, height: number) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Este navegador no dibuja en un lienzo");
    this.context = context;
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    // Se miran de costado casi siempre: sin esto las letras se borronean.
    this.texture.anisotropy = 4;
  }

  draw(paint: Painter): this {
    const { width, height } = this.context.canvas;
    this.context.save();
    this.context.clearRect(0, 0, width, height);
    paint(this.context, width, height);
    this.context.restore();
    this.texture.needsUpdate = true;
    return this;
  }
}

/** Uno de los dibujos de icon-paths.ts, que vienen en una caja de 24 por 24, centrado y del tamaño que se pida. */
export function strokeIcon(context: CanvasRenderingContext2D, path: string, x: number, y: number, size: number, color: string): void {
  context.save();
  context.translate(x - size / 2, y - size / 2);
  context.scale(size / 24, size / 24);
  context.strokeStyle = color;
  context.lineWidth = 2.3;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.stroke(new Path2D(path));
  context.restore();
}

/** La letra de los títulos de la app (docs/marca.md), en ese tamaño. */
function signFont(size: number): string {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--display");
  return `800 ${size}px ${family || "system-ui, sans-serif"}`;
}

/** Un lienzo no espera a la tipografía: si todavía no llegó, escribe con otra. Esto la pide, y después hay que repintar. */
export async function signFontReady(): Promise<void> {
  try {
    await document.fonts.load(signFont(48));
  } catch {
    // Sin conexión a la tipografía queda la del sistema.
  }
}

/** Las palabras cortas no cierran un renglón: "Hackatón Nacional de" queda mejor sin el "de". */
const LOOSE_END = /^.{1,3}$/u;

/** Cuánto mide un texto con esa letra, en píxeles. */
type Measure = (text: string, letter: number) => number;

/** Cuánto lugar tiene un texto. */
interface Room {
  maxWidth: number;
  /** La letra más grande que puede llevar, en píxeles, y la más chica que todavía se lee. */
  maxLetter: number;
  minLetter: number;
}

/**
 * Cómo se escribe un nombre en un cartel: en uno o dos renglones, con la letra más grande que entre. Si es tan largo que ni con la
 * más chica entra, va hasta donde alcance y sin partir una palabra: un cartel que no se lee no dice nada.
 */
export function signLines(text: string, measure: Measure, { maxWidth, maxLetter, minLetter }: Room): { lines: string[]; letter: number } {
  const linesAt = (words: readonly string[], letter: number) => layOut(words, (line) => measure(line, letter), maxWidth);
  const fits = (lines: readonly string[], letter: number) => lines.every((line) => measure(line, letter) <= maxWidth);
  let words = text.split(/\s+/).filter(Boolean);
  for (let letter = maxLetter; letter > minLetter; letter *= 0.92) {
    const lines = linesAt(words, letter);
    if (fits(lines, letter)) return { lines, letter };
  }
  while (words.length > 1 && !fits(linesAt(words, minLetter), minLetter)) {
    words = words.slice(0, -1);
    while (words.length > 1 && LOOSE_END.test(words.at(-1)!)) words = words.slice(0, -1);
  }
  return { lines: linesAt(words, minLetter), letter: minLetter };
}

/** En un renglón si entra. Si no, en dos lo más parejos que se pueda: "Meetup / La Paz", y no "Meetup La / Paz". */
function layOut(words: readonly string[], width: (line: string) => number, maxWidth: number): string[] {
  const whole = words.join(" ");
  if (words.length === 0) return [];
  if (words.length === 1 || width(whole) <= maxWidth) return [whole];
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const longest = (lines: readonly string[]) => Math.max(...lines.map(width));
  return cuts.reduce((best, cut) => (longest(cut) < longest(best) ? cut : best));
}

/** Escribe un nombre centrado en ese punto. */
export function writeCentered(context: CanvasRenderingContext2D, text: string, { x, y, ...room }: Room & { x: number; y: number }): void {
  const measure: Measure = (line, letter) => {
    context.font = signFont(letter);
    return context.measureText(line).width;
  };
  const { lines, letter } = signLines(text, measure, room);
  context.font = signFont(letter);
  context.textAlign = "center";
  context.textBaseline = "middle";
  const lineHeight = letter * 1.04;
  lines.forEach((line, i) => context.fillText(line, x, y + (i - (lines.length - 1) / 2) * lineHeight));
}
