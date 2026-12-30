// La bandera del evento, plantada en el aro ahí donde apunta la aguja: el rumbo de hoy es este evento. Está en el mismo
// sitio que en el dibujo (../../flat/Marks.tsx).
import { DoubleSide, Group, MeshStandardMaterial, type BufferGeometry } from "three";
import { HEADING } from "../../flat/view.ts";
import { Board } from "../kit/board.ts";
import { paintCloth, type Dress } from "../kit/dress.ts";
import { Flag } from "../kit/flag.ts";
import type { Materials } from "../kit/materials.ts";
import { polar, radians } from "../kit/math.ts";
import { WOOD, WOOD_DARK, YELLOW } from "../kit/palette.ts";
import { cylinder, sphere, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { RIM_HEIGHT, RIM_RADIUS } from "../layout.ts";

const POLE_HEIGHT = 6.4;
const CLOTH = { width: 4.6, height: 3, folds: 14, speed: 0.5 };
/**
 * Cuánta luz propia tiene: un reflector al pie, sin gastar otra luz en la placa. De día también, porque el sol le da de
 * atrás y su color, que es el del evento, se veía sucio.
 */
const LIT = { day: 0.3, night: 0.5 };

const pole = (): BufferGeometry[] => [
  cylinder(0.32, 0.4, 0.3, WOOD_DARK, {}, 12),
  cylinder(0.09, 0.12, POLE_HEIGHT, WOOD, {}, 10),
  sphere(0.24, YELLOW, { y: POLE_HEIGHT + 0.12 }, 12),
];

export class EventFlag {
  readonly object = new Group();
  private readonly board = new Board(512, 334);
  private readonly cloth = new MeshStandardMaterial({
    map: this.board.texture,
    emissiveMap: this.board.texture,
    emissive: "#FFFFFF",
    emissiveIntensity: 0,
    side: DoubleSide,
    roughness: 0.85,
  });
  private readonly flag = new Flag(this.cloth, CLOTH);
  /** Cuánto queda de su reflector, de 0 a 1: a las doce, entre la gente, no hay más luz que la de atrás. */
  spotlight = 1;

  constructor(materials: Materials) {
    // El dibujo cuenta los rumbos desde el norte, que está al fondo; la isla, desde el frente.
    const { x, z } = polar(radians(180 - HEADING), RIM_RADIUS);
    this.object.position.set(x, RIM_HEIGHT, z);
    this.flag.mesh.position.y = POLE_HEIGHT - CLOTH.height / 2 - 0.15;
    this.object.add(standing(pole(), materials.toy), this.flag.mesh);
  }

  dress(dress: Dress): void {
    this.board.draw((context, width, height) => paintCloth(context, dress, width, height));
  }

  step({ time, night }: Tick): void {
    this.cloth.emissiveIntensity = (LIT.day + (LIT.night - LIT.day) * night) * this.spotlight;
    this.flag.step(time);
  }
}
