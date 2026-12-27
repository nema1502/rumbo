// El sorteo: el bolillero y un regalo por premio.
import { Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, type BufferGeometry, type Object3D } from "three";
import type { PlaceOptions } from "../../types.ts";
import type { Materials } from "../kit/materials.ts";
import { ACCENT, ACCENT_SOFT, CREAM, GREEN, INK, MINT, ORANGE, SLATE, WHITE, YELLOW, type Paint } from "../kit/palette.ts";
import { box, floating, ring, rod, sphere, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { Drum } from "./drum.ts";
import { Collection, PlaceModel } from "./model.ts";

/** La altura del eje del bolillero. */
const AXLE = 1.72;
const IDLE_SPIN = 0.5;
const POKED_SPIN = 9;

const stand = (): BufferGeometry[] => [
  box(2.1, 0.5, 1.5, ACCENT, {}, 0.12),
  box(2.14, 0.12, 1.54, CREAM, { y: 0.3 }, 0.05),
  ring(0.99, 0.09, YELLOW, { y: AXLE, ry: Math.PI / 2 }, 30),
  ...[-1.02, 1.02].map((x) => box(0.2, 1.3, 0.3, YELLOW, { x, y: 0.45 }, 0.06)),
  rod(0.1, 0.36, YELLOW, { x: -1.12, y: AXLE, rz: Math.PI / 2 }, 10),
];

const crank = (): BufferGeometry[] => [
  box(0.09, 0.62, 0.09, SLATE, { x: 1.24, y: -0.05 }, 0.03),
  sphere(0.13, ORANGE, { x: 1.34, y: 0.56 }, 10),
  rod(0.07, 0.3, SLATE, { x: 1.12, rz: Math.PI / 2 }),
];

const GIFTS: readonly { x: number; z: number; size: number; paper: Paint; ribbon: Paint }[] = [
  { x: 1.75, z: 0.35, size: 0.62, paper: GREEN, ribbon: YELLOW },
  { x: -1.75, z: 0.25, size: 0.55, paper: YELLOW, ribbon: ACCENT },
  { x: 2, z: -0.55, size: 0.48, paper: CREAM, ribbon: ACCENT },
  { x: -2, z: -0.6, size: 0.6, paper: MINT, ribbon: INK },
  { x: 1.35, z: 1, size: 0.42, paper: ACCENT_SOFT, ribbon: CREAM },
];

const gift = (size: number, paper: Paint, ribbon: Paint): BufferGeometry[] => [
  box(size, size * 0.8, size, paper, {}, 0.05),
  box(size * 1.08, size * 0.2, size * 1.08, paper, { y: size * 0.7 }, 0.04),
  box(size * 0.2, size * 0.94, size * 1.1, ribbon, {}, 0.02),
  // El moño
  ...[-1, 1].map((side) => ring(size * 0.17, size * 0.05, ribbon, { x: side * size * 0.15, y: size, rz: -side * 0.5 }, 12)),
];

export class Raffle extends PlaceModel {
  private readonly crank: Object3D;
  private readonly drum = new Drum();
  private readonly gifts: Collection;
  private spin = IDLE_SPIN;

  constructor(materials: Materials) {
    super();
    this.crank = floating(crank(), materials.toy);
    this.crank.position.y = AXLE;
    this.drum.mesh.position.y = AXLE;
    const gifts = GIFTS.map(({ x, z, size, paper, ribbon }) => {
      const mesh = standing(gift(size, paper, ribbon), materials.toy);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = x;
      return mesh;
    });
    this.gifts = new Collection(gifts, 1);
    this.object.add(standing(stand(), materials.toy), this.crank, this.drum.mesh, ...glass(), ...gifts);
  }

  override arrange({ raffle }: PlaceOptions): void {
    this.gifts.show(raffle.prizes);
  }

  override poke(): void {
    this.spin = POKED_SPIN;
  }

  override step({ dt, still }: Tick): void {
    this.gifts.step(dt);
    this.spin = still ? 0 : this.spin + (IDLE_SPIN - this.spin) * dt * 0.7;
    this.crank.rotation.x += this.spin * dt;
    this.drum.step(dt, this.spin);
  }
}

/** El vidrio, y el brillo que lo hace parecer vidrio. */
function glass(): Mesh[] {
  const bubble = new Mesh(
    new SphereGeometry(0.95, 28, 20),
    new MeshStandardMaterial({ color: "#DDF3F1", transparent: true, opacity: 0.26, roughness: 0.08, depthWrite: false }),
  );
  const shine = new Mesh(
    new SphereGeometry(0.955, 20, 14, 2.2, 0.55, 0.6, 0.7),
    new MeshBasicMaterial({ color: WHITE, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  bubble.position.y = AXLE;
  shine.position.y = AXLE;
  return [bubble, shine];
}
