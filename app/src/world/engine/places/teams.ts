// Las mesas de los equipos, con sus computadoras y una bandera cada una.
import { DoubleSide, Group, MeshStandardMaterial, type BufferGeometry } from "three";
import { Flag } from "../kit/flag.ts";
import type { Dress } from "../kit/dress.ts";
import type { Materials } from "../kit/materials.ts";
import { TAU, type Point } from "../kit/math.ts";
import { ACCENT, ACCENT_SOFT, CREAM, MINT, SLATE, STONE, YELLOW, type Paint } from "../kit/palette.ts";
import { box, cylinder, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { PlaceModel } from "./model.ts";

/** Cada mesa: dónde va, y el color de su borde y de su bandera. Las del color del evento cambian con él. */
const TABLES: readonly { x: number; z: number; edge: Paint; flag: string | null }[] = [
  { x: 0, z: 0.75, edge: ACCENT, flag: null },
  { x: -1.65, z: -0.25, edge: MINT, flag: MINT },
  { x: 1.65, z: -0.25, edge: YELLOW, flag: YELLOW },
  { x: -0.75, z: -1.45, edge: ACCENT_SOFT, flag: null },
];
const TABLE_ROOM = 0.98;
const LAPTOPS = 3;

function table(edge: Paint): BufferGeometry[] {
  const laptops = Array.from({ length: LAPTOPS }, (_, i) => {
    const angle = (i / LAPTOPS) * TAU + 0.5;
    const around = (out: number) => ({ x: Math.cos(angle) * out, z: Math.sin(angle) * out });
    const keyboard = box(0.3, 0.025, 0.22, STONE, {}, 0.01).rotateY(-angle + Math.PI / 2);
    const screen = box(0.3, 0.2, 0.02, SLATE, { z: -0.12, rx: -0.25 }, 0.01).rotateY(-angle - Math.PI / 2);
    const outer = around(0.36);
    const inner = around(0.3);
    return [keyboard.translate(outer.x, 0.61, outer.z), screen.translate(inner.x, 0.62, inner.z)];
  });
  return [
    cylinder(0.62, 0.62, 0.09, CREAM, { y: 0.52 }, 24),
    cylinder(0.63, 0.63, 0.05, edge, { y: 0.5 }, 24),
    cylinder(0.08, 0.1, 0.5, SLATE, {}, 10),
    cylinder(0.32, 0.36, 0.06, SLATE, {}, 16),
    cylinder(0.02, 0.02, 1.05, SLATE, { y: 0.6 }, 6),
    ...laptops.flat(),
  ];
}

export class Teams extends PlaceModel {
  private readonly flags: Flag[] = [];
  private readonly eventCloth = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.9 });

  constructor(materials: Materials) {
    super();
    for (const { x, z, edge, flag: color } of TABLES) {
      const cloth = color ? new MeshStandardMaterial({ color, side: DoubleSide, roughness: 0.9 }) : this.eventCloth;
      const flag = new Flag(cloth, { width: 0.42, height: 0.26 });
      flag.mesh.position.y = 1.52;
      const spot = new Group();
      spot.position.set(x, 0, z);
      spot.add(standing(table(edge), materials.toy), flag.mesh);
      this.flags.push(flag);
      this.object.add(spot);
    }
  }

  override dress({ accent }: Dress): void {
    this.eventCloth.color.set(accent);
  }

  override step({ time }: Tick): void {
    for (const flag of this.flags) flag.step(time);
  }

  /** Alrededor de las mesas sí se queda gente: solo están ocupadas ellas. */
  override blocks(point: Point): boolean {
    return TABLES.some(({ x, z }) => Math.hypot(point.x - x, point.z - z) < TABLE_ROOM);
  }
}
