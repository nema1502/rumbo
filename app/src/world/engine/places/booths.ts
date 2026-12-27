// Los stands: de dos a seis puestitos, cada uno con su color. Hasta tres van en una fila; con más, en dos.
import { type BufferGeometry, type Object3D } from "three";
import type { PlaceOptions } from "../../types.ts";
import type { Materials } from "../kit/materials.ts";
import { approach, type Point } from "../kit/math.ts";
import { ACCENT, ACCENT_SOFT, CREAM, GREEN, MINT, ORANGE, SLATE, WHITE, WOOD, YELLOW, type Paint } from "../kit/palette.ts";
import { ball, box, cylinder, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { awning } from "./awning.ts";
import { Collection, PlaceModel } from "./model.ts";

const COLORS: readonly (readonly [cloth: Paint, stripe: Paint])[] = [
  [ACCENT, CREAM],
  [YELLOW, WHITE],
  [MINT, CREAM],
  [SLATE, YELLOW],
  [ACCENT_SOFT, WHITE],
  [GREEN, CREAM],
];
const ONE_ROW = 3;
const SPACING = 1.42;

/** Lo que muestra cada uno en su mesa: una cosa distinta que el de al lado. */
const SAMPLES: readonly (() => BufferGeometry)[] = [
  () => ball(0.1, YELLOW, { x: 0.3, y: 0.78, z: 0.15 }),
  () => cylinder(0.09, 0.07, 0.2, MINT, { x: 0.3, y: 0.7, z: 0.1 }, 10),
  () => box(0.24, 0.16, 0.18, ORANGE, { x: 0.28, y: 0.7, z: 0.1 }, 0.03),
];

const booth = (cloth: Paint, stripe: Paint, index: number): BufferGeometry[] => [
  box(1.1, 0.62, 0.6, CREAM, { z: 0.1 }, 0.05),
  box(1.16, 0.1, 0.68, WOOD, { y: 0.6, z: 0.1 }, 0.03),
  box(0.5, 0.26, 0.05, cloth, { y: 0.2, z: 0.42 }, 0.03),
  ...[-0.52, 0.52].flatMap((x) => [
    cylinder(0.035, 0.035, 1.55, SLATE, { x, z: -0.2 }, 6),
    cylinder(0.03, 0.03, 1.35, SLATE, { x, z: 0.38 }, 6),
  ]),
  ...awning({ width: 1.25, depth: 0.95, drop: 0.3, stripes: 5 }, cloth, stripe, { y: 1.5, z: 0.12 }),
  SAMPLES[index % SAMPLES.length]!(),
  box(0.26, 0.02, 0.18, WHITE, { x: -0.22, y: 0.7, z: 0.2 }, 0.008),
];

export class Booths extends PlaceModel {
  private readonly stands: Object3D[];
  private readonly visible: Collection;

  constructor(materials: Materials) {
    super();
    this.stands = COLORS.map(([cloth, stripe], i) => standing(booth(cloth, stripe, i), materials.toy));
    this.visible = new Collection(this.stands, ONE_ROW);
    this.object.add(...this.stands);
  }

  get count(): number {
    return this.visible.shown;
  }

  override arrange({ booths }: PlaceOptions): void {
    this.visible.show(booths.count);
  }

  /** Dónde va cada uno, y cuánto gira para mirar a quien viene. */
  spot(index: number): Point & { heading: number } {
    const front = this.count > ONE_ROW ? Math.ceil(this.count / 2) : this.count;
    const behind = index >= front;
    const inRow = behind ? this.count - front : front;
    const x = ((behind ? index - front : index) - (inRow - 1) / 2) * SPACING;
    // Las puntas de la fila se corren hacia adelante: queda en arco.
    return { x, z: (behind ? -1.35 : 0.35) + Math.abs(x) * 0.2, heading: -x * 0.13 };
  }

  override step({ dt }: Tick): void {
    this.visible.step(dt);
    this.stands.slice(0, this.count).forEach((stand, i) => {
      const { x, z, heading } = this.spot(i);
      stand.position.x += (x - stand.position.x) * approach(8, dt);
      stand.position.z += (z - stand.position.z) * approach(8, dt);
      stand.rotation.y = heading;
    });
  }

  override blocks({ x, z }: Point): boolean {
    return Math.abs(x) < 2.6 && z < 1.5;
  }
}
