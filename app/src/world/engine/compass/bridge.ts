// El puente, del aro a la puerta. Se tiende tabla por tabla cuando abre la inscripción, desde el aro hacia la isla.
import type { InstancedMesh } from "three";
import { Copies } from "../kit/copies.ts";
import type { Materials } from "../kit/materials.ts";
import { clamp, type Point } from "../kit/math.ts";
import { CREAM, WOOD, WOOD_DARK } from "../kit/palette.ts";
import { box, cylinder, merged } from "../kit/shapes.ts";
import { Spring } from "../kit/spring.ts";
import type { Tick } from "../kit/tick.ts";
import type { Timeline } from "../kit/timeline.ts";
import { GROUND_HEIGHT } from "../layout.ts";

const PLANKS = 17;
const FIRST_PLANK = 11.35;
const PLANK_STEP = 0.455;
const START = 11.2;
const LENGTH = 7.7;
const HALF_WIDTH = 1.1;
/** El aro está un poco más alto que la isla, y en el medio el puente se arquea. */
const RISE = 0.18;
const ARCH = 0.62;

export const isOnBridge = ({ x, z }: Point): boolean => Math.abs(x) < HALF_WIDTH && z > 11.4;

export function bridgeHeight(z: number): number {
  const along = clamp((z - START) / LENGTH, 0, 1);
  return GROUND_HEIGHT + RISE * along + Math.sin(along * Math.PI) * ARCH;
}

const plank = () =>
  merged([
    box(1.9, 0.12, 0.4, WOOD, {}, 0.04),
    // Los postes y el pasamanos de cada lado
    ...[-0.9, 0.9].flatMap((x) => [
      cylinder(0.05, 0.05, 0.55, WOOD_DARK, { x }, 6),
      box(0.05, 0.05, 0.5, CREAM, { x, y: 0.48 }, 0.02),
    ]),
  ]);

export class Bridge {
  readonly mesh: InstancedMesh;
  private readonly copies: Copies;
  private readonly planks = Array.from({ length: PLANKS }, () => new Spring(0, 210, 13));
  private readonly timeline: Timeline;
  private readonly onPlank: (z: number) => void;

  /** `onPlank` avisa cuando se apoya una tabla, para que el agua haga su onda. */
  constructor(materials: Materials, timeline: Timeline, onPlank: (z: number) => void) {
    this.copies = new Copies(plank(), materials.toy, PLANKS);
    this.mesh = this.copies.mesh;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.timeline = timeline;
    this.onPlank = onPlank;
  }

  lay(open: boolean): void {
    this.planks.forEach((size, i) => {
      const fromRim = PLANKS - 1 - i;
      this.timeline.after(open ? fromRim * 0.055 : i * 0.02, () => {
        size.target = open ? 1 : 0;
        if (open && i % 3 === 0) this.onPlank(FIRST_PLANK + i * PLANK_STEP);
      });
    });
  }

  step({ dt }: Tick): void {
    this.planks.forEach((spring, i) => {
      spring.step(dt);
      const size = Math.max(0, spring.value);
      const z = FIRST_PLANK + i * PLANK_STEP;
      const missing = 1 - Math.min(1, size);
      // Sube desde el agua, y las tablas de un lado y del otro llegan ladeadas al revés.
      const y = bridgeHeight(z) - missing * 1.6;
      this.copies.put(i, { x: 0, y, z, rz: (1 - size) * (i % 2 ? 0.5 : -0.5), size: Math.min(1.1, size) });
    });
    this.copies.commit();
    this.mesh.visible = this.planks.some((spring) => spring.value > 0.01);
  }
}
