// El café de quien auspicia: el quiosco es la taza.
import { Mesh, type BufferGeometry } from "three";
import type { Materials } from "../kit/materials.ts";
import { ACCENT, ACCENT_SOFT, CREAM, WHITE, WOOD, WOOD_DARK } from "../kit/palette.ts";
import { ball, box, cylinder, lathe, merged, ring, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { awning } from "./awning.ts";
import { PlaceModel, type CrewSpot } from "./model.ts";
import { Smoke } from "./smoke.ts";

const CUP_PROFILE = [
  [0, 0.3], [0.72, 0.3], [0.86, 0.42], [1.02, 1.1], [1.1, 1.95], [1.04, 2], [0.97, 1.92], [0.93, 1.6], [0, 1.6],
] as const;
const FOAM = "#C99A6B";

const kiosk = (): BufferGeometry[] => [
  // El platito
  cylinder(1.45, 1.35, 0.16, WHITE, {}, 32),
  ring(1.36, 0.06, ACCENT, { y: 0.16, rx: Math.PI / 2 }, 32),
  // La taza, con su asa y el café
  lathe(CUP_PROFILE, CREAM, {}, 32),
  ring(0.42, 0.12, CREAM, { x: -1.22, y: 1.15, sy: 1.15 }, 18),
  cylinder(0.95, 0.95, 0.03, "#6B3F22", { y: 1.74 }, 28),
  ball(0.3, FOAM, { y: 1.75, x: 0.15, sy: 0.12 }),
  ball(0.2, FOAM, { y: 1.75, x: -0.32, z: 0.25, sy: 0.12 }),
  // El mostrador
  box(1.5, 0.12, 0.55, WOOD, { y: 0.84, z: 1.12 }, 0.04),
  box(0.1, 0.66, 0.1, WOOD_DARK, { x: -0.6, y: 0.18, z: 1.28 }, 0.02),
  box(0.1, 0.66, 0.1, WOOD_DARK, { x: 0.6, y: 0.18, z: 1.28 }, 0.02),
  cylinder(0.1, 0.075, 0.18, WHITE, { x: 0.45, y: 0.96, z: 1.2 }, 12),
  cylinder(0.1, 0.075, 0.18, ACCENT_SOFT, { x: 0.18, y: 0.96, z: 1.22 }, 12),
  ...awning({ width: 1.6, depth: 0.6, drop: 0.24, stripes: 5 }, ACCENT, CREAM, { y: 1.72, z: 1.2 }),
];

export class Coffee extends PlaceModel {
  override readonly crew: readonly CrewSpot[] = [{ x: 1.35, z: 0.55, heading: -0.4 }];
  private readonly steam = new Smoke(4);

  constructor(materials: Materials) {
    super();
    const hatch = merged([box(1.05, 0.62, 0.3, WHITE, { y: 0.95, z: 0.84 }, 0.05)]);
    this.steam.mesh.position.y = 1.95;
    this.object.add(standing(kiosk(), materials.toy), new Mesh(hatch, materials.window), this.steam.mesh);
  }

  override step({ time }: Tick): void {
    this.steam.step(time);
  }
}
