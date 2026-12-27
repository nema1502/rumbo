// Cómo está vestido el evento: su nombre, su color y su bandera, que es un dibujo o el logo propio. Lo usan la puerta, la
// pantalla del escenario y la vela del barco, y los tres se repintan cuando cambia algo mientras se arma.
import { Color } from "three";
import { ICONS } from "../../icon-paths.ts";
import type { EmblemId } from "../../types.ts";
import { strokeIcon } from "./board.ts";
import { CREAM, INK, WHITE } from "./palette.ts";

export interface Dress {
  name: string;
  /** El color del evento, ya resuelto. */
  accent: string;
  emblem: EmblemId;
  /** El logo propio, cuando ya se cargó. */
  logo: HTMLImageElement | null;
}

/** La tinta o la crema, la que mejor se lea sobre ese color. */
export function inkOver(background: string): string {
  const { r, g, b } = new Color(background);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Más claro que esto, la tinta contrasta mejor que la crema.
  return luminance > 0.19 ? INK : CREAM;
}

/** La bandera sola, sin paño: el dibujo en la tinta que se pida, o el logo sobre su fondo blanco. */
export function drawMark(context: CanvasRenderingContext2D, dress: Dress, x: number, y: number, size: number, ink: string): void {
  if (!dress.logo) {
    strokeIcon(context, ICONS[dress.emblem], x, y, size, ink);
    return;
  }
  // Los logos ajenos van siempre sobre blanco, también de noche.
  context.fillStyle = WHITE;
  context.beginPath();
  context.roundRect(x - size / 2, y - size / 2, size, size, size * 0.14);
  context.fill();
  // Un SVG sin medidas propias dice que mide cero: se toma como cuadrado.
  const logoWidth = dress.logo.naturalWidth || 1;
  const logoHeight = dress.logo.naturalHeight || 1;
  const scale = (size * 0.84) / Math.max(logoWidth, logoHeight);
  const width = logoWidth * scale;
  const height = logoHeight * scale;
  context.drawImage(dress.logo, x - width / 2, y - height / 2, width, height);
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
