// El puente, del aro a la puerta. Se tiende tabla por tabla cuando abre la inscripción, desde el aro hacia la isla. De qué
// son las tablas lo dice cada mundo: de madera, o de luz.
import type { InstancedMesh } from "three";
import { Copies } from "../kit/copies.ts";
import { clamp, type Point } from "../kit/math.ts";
import { Spring } from "../kit/spring.ts";
import type { Tick } from "../kit/tick.ts";
import type { Timeline } from "../kit/timeline.ts";
import { GROUND_HEIGHT } from "../layout.ts";
import type { Plank } from "../themes/theme.ts";

const PLANKS = 17;
const FIRST_PLANK = 11.35;
/** A cuánto está una tabla de la otra. */
export const PLANK_STEP = 0.455;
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

/** Cuánto se inclina el puente en ese punto, en radianes. */
const slopeAt = (z: number): number => Math.atan((bridgeHeight(z - 0.1) - bridgeHeight(z + 0.1)) / 0.2);

export class Bridge {
  readonly mesh: InstancedMesh;
  private readonly copies: Copies;
  private readonly planks = Array.from({ length: PLANKS }, () => new Spring(0, 210, 13));
  private readonly timeline: Timeline;
  private readonly curved: boolean;
  private readonly onPlank: (z: number) => void;

  /** `onPlank` avisa cuando se apoya una tabla, para que lo de abajo haga su onda. */
  constructor({ shape, material, curved }: Plank, timeline: Timeline, onPlank: (z: number) => void) {
    this.copies = new Copies(shape, material, PLANKS);
    this.mesh = this.copies.mesh;
    // La luz no hace sombra.
    this.mesh.castShadow = !material.transparent;
    this.mesh.receiveShadow = !material.transparent;
    this.timeline = timeline;
    this.curved = curved;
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
      // Sube desde abajo, y las tablas de un lado y del otro llegan ladeadas al revés.
      const y = bridgeHeight(z) - missing * 1.6;
      const rx = this.curved ? slopeAt(z) : 0;
      this.copies.put(i, { x: 0, y, z, rx, rz: (1 - size) * (i % 2 ? 0.5 : -0.5), size: Math.min(1.1, size) });
    });
    this.copies.commit();
    this.mesh.visible = this.planks.some((spring) => spring.value > 0.01);
  }
}
