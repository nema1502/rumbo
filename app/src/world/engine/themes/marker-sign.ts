// El cartel redondo de un lugar que todavía no se puso, con su dibujo. Siempre mira a la cámara.
import { Sprite, SpriteMaterial } from "three";
import { ICONS } from "../../icon-paths.ts";
import type { PlaceId } from "../../types.ts";
import { Board, strokeIcon } from "../kit/board.ts";
import { TAU } from "../kit/math.ts";
import { INK } from "../kit/palette.ts";

export interface SignLook {
  fill: string;
  border: string;
  /** Un borde cortado dice "acá va algo", como en el dibujo sin motor. */
  dashed?: boolean;
}

const PIXELS = 128;
const HEIGHT = 1.5;
const SIZE = 1.25;

export function signFor(place: PlaceId, { fill, border, dashed = false }: SignLook): Sprite {
  const board = new Board(PIXELS, PIXELS).draw((context, width, height) => {
    context.beginPath();
    context.arc(width / 2, height / 2, 58, 0, TAU);
    context.fillStyle = fill;
    context.fill();
    context.lineWidth = 7;
    context.strokeStyle = border;
    if (dashed) context.setLineDash([19, 14]);
    context.stroke();
    context.setLineDash([]);
    strokeIcon(context, ICONS[place], width / 2, height / 2, 72, INK);
  });
  const sign = new Sprite(new SpriteMaterial({ map: board.texture }));
  sign.position.y = HEIGHT;
  sign.scale.set(SIZE, SIZE, 1);
  return sign;
}
