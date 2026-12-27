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

const MAX_LINES = 2;
const MIN_LETTER = 18;

/** Dónde va un texto y cuánto lugar tiene. */
interface TextBox {
  x: number;
  y: number;
  maxWidth: number;
  /** La letra más grande que puede llevar, en píxeles. */
  maxLetter: number;
}

/** Escribe un texto centrado, en uno o dos renglones, con la letra más grande que entre. */
export function writeCentered(context: CanvasRenderingContext2D, text: string, { x, y, maxWidth, maxLetter }: TextBox): void {
  let letter = maxLetter;
  let lines: string[] = [];
  for (;;) {
    context.font = signFont(letter);
    lines = linesOf(context, text, maxWidth);
    const fits = lines.length <= MAX_LINES && lines.every((line) => context.measureText(line).width <= maxWidth);
    if (fits || letter < MIN_LETTER) break;
    letter *= 0.92;
  }
  context.textAlign = "center";
  context.textBaseline = "middle";
  const lineHeight = letter * 1.04;
  lines.forEach((line, i) => context.fillText(line, x, y + (i - (lines.length - 1) / 2) * lineHeight));
}

function linesOf(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && context.measureText(longer).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return line ? [...lines, line] : lines;
}
