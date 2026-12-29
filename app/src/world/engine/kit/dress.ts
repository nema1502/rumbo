// Cómo está vestido el evento: su nombre, su color y su bandera, que es un dibujo o el logo propio. Lo llevan la bandera
// del aro, la puerta, la pantalla del escenario y la vela del barco, y todos se repintan si cambia mientras se arma.
import { roundBox } from "../../../lib/round-box.ts";
import { ACCENTS } from "../../flat/palette.ts";
import { ICONS } from "../../icon-paths.ts";
import type { Rect, WorldLook } from "../../types.ts";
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
  if (dress.logo) drawLogo(context, dress.logo, { x: width / 2, y: height / 2, width: width * 0.8, height: height * 0.74 });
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
  roundBox(context, x - size, y - size / 2, size * 2, size, size * 0.14);
  context.fill();
  drawLogo(context, dress.logo, { x, y, width: size * 1.8, height: size * 0.84 });
}

/** El logo entero, centrado y tan grande como entre en ese hueco, sin deformarlo. */
function drawLogo(context: CanvasRenderingContext2D, logo: HTMLImageElement, room: Rect): void {
  // Un SVG sin medidas propias dice que mide cero: se toma como cuadrado.
  const logoWidth = logo.naturalWidth || 1;
  const logoHeight = logo.naturalHeight || 1;
  const scale = Math.min(room.width / logoWidth, room.height / logoHeight);
  const width = logoWidth * scale;
  const height = logoHeight * scale;
  context.drawImage(logo, room.x - width / 2, room.y - height / 2, width, height);
}

/** Los logos que ya se trajeron. Mientras se escribe el nombre la bandera se repinta con cada letra, y no puede parpadear. */
export class Logos {
  private readonly images = new Map<string, HTMLImageElement | null>();
  private readonly onArrived: () => void;

  constructor(onArrived: () => void) {
    this.onArrived = onArrived;
  }

  /** El logo, si ya llegó. Si no, lo pide y avisa cuando esté. Uno que no se pudo traer queda en null: va el dibujo. */
  get(url: string | null): HTMLImageElement | null {
    if (!url) return null;
    const known = this.images.get(url);
    if (known !== undefined) return known;
    this.images.set(url, null);
    const image = new Image();
    image.src = url;
    image.decode().then(
      () => {
        this.images.set(url, image);
        this.onArrived();
      },
      () => {},
    );
    return null;
  }
}
