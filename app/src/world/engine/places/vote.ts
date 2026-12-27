// Lo que comparten los edificios donde se vota: el faro de la isla y el observatorio del espacio. Sus lucecitas dicen una
// sola cosa: si se está votando. Los votos suben un rato después y de a varios (day/ y lanterns.ts), para que nadie una
// una luz con quien acaba de votar.
import { Color, MeshBasicMaterial, SphereGeometry, type BufferGeometry, type InstancedMesh } from "three";
import { Copies } from "../kit/copies.ts";
import { approach, type Point3 } from "../kit/math.ts";
import { ACCENT, CREAM, INK, WOOD } from "../kit/palette.ts";
import { box } from "../kit/shapes.ts";
import { PlaceModel } from "./model.ts";

export abstract class VotePlace extends PlaceModel {
  /** A qué altura, desde su piso, salen los votos. */
  abstract readonly mouth: number;

  /** Se abrió o se cerró la votación. */
  abstract vote(open: boolean): void;
}

/** La urna, adelante del edificio. */
export const ballotBox = (): BufferGeometry[] => [
  box(0.9, 0.34, 0.7, WOOD, { z: 1.65 }, 0.04),
  box(0.72, 0.62, 0.55, CREAM, { y: 0.32, z: 1.65 }, 0.05),
  box(0.8, 0.12, 0.63, ACCENT, { y: 0.9, z: 1.65 }, 0.04),
  box(0.36, 0.05, 0.06, INK, { y: 1, z: 1.65 }, 0.01),
];

/** Una lucecita: cuánto falta para que le toque prenderse, cuánto brilla y el destello al prenderse. */
interface Bulb {
  at: Point3;
  delay: number;
  glow: number;
  flash: number;
}

/** Al abrir se prenden de a una, en el orden de la lista. */
const NEXT_BULB = 0.025;

export class VoteBulbs {
  readonly mesh: InstancedMesh;
  private readonly copies: Copies;
  private readonly bulbs: Bulb[];
  private on = false;
  private readonly dark = new Color("#8695A5");
  private readonly lit = new Color("#FFD564");
  private readonly shade = new Color();

  constructor(points: readonly Point3[]) {
    this.copies = new Copies(new SphereGeometry(0.075, 10, 8), new MeshBasicMaterial(), points.length);
    this.mesh = this.copies.mesh;
    this.bulbs = points.map((at) => ({ at, delay: 0, glow: 0, flash: 0 }));
    this.bulbs.forEach((bulb, i) => this.paint(bulb, i));
    this.copies.commit();
  }

  turn(on: boolean): void {
    if (this.on === on) return;
    this.on = on;
    this.bulbs.forEach((bulb, i) => (bulb.delay = on ? i * NEXT_BULB : 0));
  }

  step(dt: number): void {
    const target = this.on ? 1 : 0;
    let changed = false;
    this.bulbs.forEach((bulb, i) => {
      if (Math.abs(target - bulb.glow) < 0.01 && bulb.flash === 0) return;
      changed = true;
      this.light(bulb, dt, target);
      this.paint(bulb, i);
    });
    if (changed) this.copies.commit();
  }

  private light(bulb: Bulb, dt: number, target: number): void {
    if (bulb.delay > 0) {
      bulb.delay -= dt;
      if (bulb.delay <= 0) bulb.flash = 1;
      return;
    }
    bulb.glow += (target - bulb.glow) * approach(8, dt);
    bulb.flash = Math.max(0, bulb.flash - dt * 1.3);
  }

  private paint({ at, glow, flash }: Bulb, index: number): void {
    this.copies.put(index, { ...at, size: 1 + glow * 0.35 + flash * 1.3 });
    this.copies.tint(index, this.shade.copy(this.dark).lerp(this.lit, glow));
  }
}
