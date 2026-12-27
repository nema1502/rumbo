// La boya de un lugar que todavía no está: flota, se mece y muestra qué se puede poner ahí.
import { Group, Sprite, SpriteMaterial, type BufferGeometry, type Object3D } from "three";
import { ICONS } from "../../../icon-paths.ts";
import type { PlaceId } from "../../../types.ts";
import { Board, strokeIcon } from "../../kit/board.ts";
import type { Materials } from "../../kit/materials.ts";
import { TAU } from "../../kit/math.ts";
import { CREAM, INK, ORANGE, SLATE } from "../../kit/palette.ts";
import { between } from "../../kit/random.ts";
import { cylinder, floating, lathe } from "../../kit/shapes.ts";
import { Spring } from "../../kit/spring.ts";
import type { Tick } from "../../kit/tick.ts";
import type { Marker } from "../theme.ts";

const float = (): BufferGeometry[] => [
  lathe([[0, -0.2], [0.5, -0.2], [0.66, 0], [0.62, 0.2], [0.42, 0.42], [0, 0.46]], ORANGE),
  lathe([[0.655, 0.02], [0.625, 0.2], [0.53, 0.31], [0.545, 0.31], [0.66, 0.2], [0.675, 0.02]], CREAM),
  cylinder(0.05, 0.05, 0.6, SLATE, { y: 0.4 }, 8),
];

export class Buoy implements Marker {
  readonly object = new Group();
  private readonly float: Object3D;
  private readonly size = new Spring(0, 120, 12);
  private readonly offset = between(0, 9);
  /** Cuánto le queda del saltito. */
  private hopping = 0;

  constructor(place: PlaceId, materials: Materials) {
    this.float = floating(float(), materials.toy);
    this.object.add(this.float, signFor(place));
    this.object.visible = false;
  }

  get shown(): boolean {
    return this.size.target === 1;
  }

  show(visible: boolean): void {
    this.size.target = visible ? 1 : 0;
  }

  hop(): void {
    this.hopping = 1;
  }

  step({ dt, time }: Tick): void {
    this.size.step(dt);
    this.hopping = Math.max(0, this.hopping - dt * 1.4);
    this.object.visible = this.size.value > 0.02;
    if (!this.object.visible) return;
    const t = time + this.offset;
    const bounces = Math.abs(Math.sin(this.hopping * Math.PI * 3)) * this.hopping;
    this.object.scale.setScalar(this.size.value);
    this.object.position.y = 0.05 + Math.sin(t * 1.6) * 0.09 + bounces;
    this.float.rotation.set(Math.sin(t * 1.3) * 0.12, 0, Math.cos(t * 1.1) * 0.12);
  }
}

/** El cartel redondo con el dibujo del lugar, que siempre mira a la cámara. */
function signFor(place: PlaceId): Sprite {
  const board = new Board(128, 128).draw((context, width, height) => {
    context.beginPath();
    context.arc(width / 2, height / 2, 58, 0, TAU);
    context.fillStyle = CREAM;
    context.fill();
    context.lineWidth = 7;
    context.strokeStyle = ORANGE;
    context.stroke();
    strokeIcon(context, ICONS[place], width / 2, height / 2, 72, INK);
  });
  const sign = new Sprite(new SpriteMaterial({ map: board.texture }));
  sign.position.y = 1.5;
  sign.scale.set(1.25, 1.25, 1);
  return sign;
}
