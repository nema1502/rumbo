// El barco de quien auspicia. De ahí salen las monedas cuando llega la fuente, y ahí vuelve lo que sobró al terminar.
import { DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, type BufferGeometry, type Texture } from "three";
import { Board } from "../../kit/board.ts";
import { paintMark, type Dress } from "../../kit/dress.ts";
import { Flag } from "../../kit/flag.ts";
import type { Materials } from "../../kit/materials.ts";
import type { Point3 } from "../../kit/math.ts";
import { CREAM, INK, WOOD, WOOD_DARK, YELLOW } from "../../kit/palette.ts";
import { box, cylinder, floating, lathe } from "../../kit/shapes.ts";
import type { Tick } from "../../kit/tick.ts";
import type { Vessel } from "../theme.ts";
import { Lane } from "./lane.ts";

const HULL_STRETCH = 1.75;
const WATERLINE = -0.18;
/** La altura del cofre. */
const HOLD_HEIGHT = 0.9;

const hull = (): BufferGeometry[] => [
  lathe([[0, 0], [0.4, 0.02], [0.62, 0.2], [0.7, 0.55], [0.63, 0.55], [0.55, 0.3], [0, 0.26]], INK, { sx: HULL_STRETCH }, 28),
  lathe([[0.71, 0.5], [0.76, 0.56], [0.71, 0.62], [0.63, 0.56], [0.71, 0.5]], CREAM, { sx: HULL_STRETCH }, 28),
  cylinder(0.045, 0.06, 2.5, WOOD_DARK, { y: 0.3, x: 0.1 }, 8),
  // El cofre
  box(0.62, 0.34, 0.46, WOOD, { x: -0.72, y: 0.32 }, 0.05),
  box(0.66, 0.1, 0.5, YELLOW, { x: -0.72, y: 0.6 }, 0.03),
];

export class Boat implements Vessel {
  readonly object = new Group();
  private readonly lane = new Lane();
  private readonly mainsail = new Board(256, 384);
  private readonly sails: Mesh[];
  private readonly flag = new Flag(clothOf({ color: YELLOW }), { width: 0.5, height: 0.26 });

  constructor(materials: Materials) {
    const main = sail(1.35, 2.05, clothOf({ map: this.mainsail.texture }));
    main.position.set(0.18, 0.66, 0);
    const jib = sail(-0.85, 1.6, clothOf({ color: CREAM }));
    jib.position.set(0.02, 0.72, 0);
    this.sails = [main, jib];
    this.flag.mesh.position.set(0.1, 2.76, 0);
    this.object.add(floating(hull(), materials.toy), main, jib, this.flag.mesh);
  }

  get hold(): Point3 {
    const { x, z } = this.object.position;
    return { x, y: HOLD_HEIGHT, z };
  }

  dress(dress: Dress): void {
    this.mainsail.draw((context, width, height) => {
      context.fillStyle = dress.accent;
      context.fillRect(0, 0, width, height);
      // La vela es un triángulo: el dibujo va abajo y contra el mástil, donde hay tela.
      paintMark(context, dress, width * 0.33, height * 0.72, width * 0.46, dress.onAccent);
    });
  }

  step(tick: Tick): void {
    const { x, z, heading } = this.lane.step(tick);
    const { time } = tick;
    this.object.position.set(x, WATERLINE + Math.sin(time * 1.9) * 0.05, z);
    this.object.rotation.set(Math.sin(time * 1.7) * 0.05, heading, Math.sin(time * 1.3) * 0.06);
    this.sails.forEach((cloth, i) => (cloth.rotation.y = 0.35 + Math.sin(time * 0.9 + i * 0.4) * 0.12));
    this.flag.step(time);
  }
}

/** Tela: se ve de los dos lados. */
const clothOf = (look: { color?: string; map?: Texture }): MeshStandardMaterial =>
  new MeshStandardMaterial({ ...look, side: DoubleSide, roughness: 0.9 });

/** Una vela triangular inflada: de largo `foot` sobre la botavara y `luff` por el mástil. */
function sail(foot: number, luff: number, material: MeshStandardMaterial): Mesh {
  const cloth = new PlaneGeometry(1, 1, 8, 8);
  const points = cloth.getAttribute("position");
  const texture = cloth.getAttribute("uv");
  for (let i = 0; i < points.count; i++) {
    const up = points.getY(i) + 0.5;
    const out = (points.getX(i) + 0.5) * (1 - up);
    const belly = Math.sin(Math.min(1, out + up * 0.5) * Math.PI) * 0.16 * (1 - up * 0.6);
    points.setXYZ(i, foot * out, luff * up + 0.08 * out, belly);
    // Sin esto el dibujo se angosta con la vela.
    texture.setXY(i, out, up);
  }
  cloth.computeVertexNormals();
  const mesh = new Mesh(cloth, material);
  mesh.castShadow = true;
  return mesh;
}
