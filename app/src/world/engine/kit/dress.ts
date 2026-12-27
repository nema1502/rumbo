// Cómo está vestido el evento: su nombre, su color y su bandera, que es un dibujo o el logo propio. Lo llevan la bandera
// del aro, la puerta, la pantalla del escenario y la vela del barco, y todos se repintan si cambia mientras se arma.
import { ACCENTS } from "../../flat/palette.ts";
import { ICONS } from "../../icon-paths.ts";
import type { WorldLook } from "../../types.ts";
import { strokeIcon } from "./board.ts";
import { CREAM, WHITE } from "./palette.ts";

export interface Dress {
  name: string;
  /** El color del evento, y el que se lee encima. Son los de día: la noche la ponen las luces. */
  accent: string;
  onAccent: string;
  emblem: WorldLook["emblem"];
  /** El logo propio, cuando ya se cargó. */
  logo: HTMLImageElement | null;
}

export function dressFor(name: string, look: WorldLook, logo: HTMLImageElement | null): Dress {
  const { accent, onAccent } = ACCENTS[look.accent];
  return { name, accent: accent[0], onAccent: onAccent[0], emblem: look.emblem, logo };
}

/** Un paño entero: el color del evento con su dibujo o, si hay logo, crema con el logo. */
export function paintCloth(context: CanvasRenderingContext2D, dress: Dress, width: number, height: number): void {
  context.fillStyle = dress.logo ? CREAM : dress.accent;
  context.fillRect(0, 0, width, height);
  const size = Math.min(width, height);
  if (dress.logo) drawLogo(context, dress.logo, width / 2, height / 2, width * 0.8, height * 0.74);
  else strokeIcon(context, ICONS[dress.emblem], width / 2, height / 2, size * 0.72, dress.onAccent);
}

/** El dibujo solo, para poner sobre algo que ya tiene su color. El logo va sobre blanco, también de noche. */
export function paintMark(context: CanvasRenderingContext2D, dress: Dress, x: number, y: number, size: number, ink: string): void {
  if (!dress.logo) {
    strokeIcon(context, ICONS[dress.emblem], x, y, size, ink);
    return;
  }
  context.fillStyle = WHITE;
  context.beginPath();
  context.roundRect(x - size, y - size / 2, size * 2, size, size * 0.14);
  context.fill();
  drawLogo(context, dress.logo, x, y, size * 1.8, size * 0.84);
}

/** El logo entero, tan grande como entre, sin deformarlo. */
function drawLogo(context: CanvasRenderingContext2D, logo: HTMLImageElement, x: number, y: number, maxWidth: number, maxHeight: number): void {
  // Un SVG sin medidas propias dice que mide cero: se toma como cuadrado.
  const logoWidth = logo.naturalWidth || 1;
  const logoHeight = logo.naturalHeight || 1;
  const scale = Math.min(maxWidth / logoWidth, maxHeight / logoHeight);
  const width = logoWidth * scale;
  const height = logoHeight * scale;
  context.drawImage(logo, x - width / 2, y - height / 2, width, height);
}

/** Trae el logo, o null si no se pudo: entonces queda el dibujo. */
export async function loadLogo(url: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}
