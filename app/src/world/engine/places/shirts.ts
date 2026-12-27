// Las poleras: tres colgadas de una soga y las pilas de las que hay, que crecen y bajan con la cantidad que se elige.
import { Color, ExtrudeGeometry, Group, Shape, type BufferGeometry } from "three";
import type { PlaceOptions } from "../../types.ts";
import { Copies } from "../kit/copies.ts";
import type { Dress } from "../kit/dress.ts";
import type { Materials } from "../kit/materials.ts";
import { ACCENT, CREAM, GREEN, INK, MINT, SLATE, WHITE, WOOD, WOOD_DARK, YELLOW, type Paint } from "../kit/palette.ts";
import { box, cylinder, floating, merged, painted, rod, sphere, standing, type Placement } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { PlaceModel, type CrewSpot } from "./model.ts";

const LINE = { y: 2.28, z: -0.55 };
const PILES = 5;
const PILE_HEIGHT = 12;
/** Cada polera de la pila representa a varias: con una por una, 300 no entran en la mesa. */
const SHIRTS_PER_FOLD = 5;
/** Las de quienes ayudan no se cuentan: se muestra una pila baja. */
const CREW_FOLDS = 10;

const rack = (): BufferGeometry[] => [
  ...[-1.75, 1.75].flatMap((x) => [
    cylinder(0.07, 0.09, 2.45, WOOD_DARK, { x, z: LINE.z }, 8),
    sphere(0.13, YELLOW, { x, y: 2.5, z: LINE.z }, 10),
  ]),
  rod(0.02, 3.5, SLATE, { y: LINE.y, z: LINE.z, rz: Math.PI / 2 }, 6),
  box(2.9, 0.12, 0.95, WOOD, { y: 0.66, z: 0.55 }, 0.04),
  box(2.7, 0.62, 0.75, GREEN, { y: 0.04, z: 0.55 }, 0.06),
];

const SHIRT_OUTLINE = [
  [-0.27, 0.42],
  [-0.5, 0.2],
  [-0.37, 0.06],
  [-0.27, 0.15],
  [-0.27, -0.42],
  [0.27, -0.42],
  [0.27, 0.15],
  [0.37, 0.06],
  [0.5, 0.2],
  [0.27, 0.42],
  [0.16, 0.46],
] as const;

function shirt(paint: Paint, size: number, at: Placement): BufferGeometry {
  const outline = new Shape().moveTo(-0.16 * size, 0.46 * size);
  for (const [x, y] of SHIRT_OUTLINE) outline.lineTo(x * size, y * size);
  // El cuello
  outline.quadraticCurveTo(0, 0.28 * size, -0.16 * size, 0.46 * size);
  const bevel = { bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 };
  return painted(new ExtrudeGeometry(outline, { depth: 0.06, curveSegments: 6, ...bevel }), paint, at);
}

/** Una polera colgada. Con `print`, lleva otra chiquita estampada en el pecho. */
const hanging = (paint: Paint, print?: string): BufferGeometry[] => [
  shirt(paint, 1.05, { y: -0.5 }),
  ...(print ? [shirt(print, 0.22, { y: -0.46, z: 0.075 })] : []),
];

export class Shirts extends PlaceModel {
  override readonly crew: readonly CrewSpot[] = [{ x: 0.7, z: -0.15, heading: 0 }];
  private readonly hung: Group[];
  private readonly folds: Copies;
  private shown = 0;
  private wanted = 0;

  constructor(materials: Materials) {
    super();
    this.hung = [hanging(ACCENT, CREAM), hanging(CREAM), hanging(MINT, INK)].map((parts, i) => {
      const hook = new Group();
      hook.position.set(-1.1 + i * 1.1, LINE.y - 0.04, LINE.z);
      hook.add(floating(parts, materials.toy));
      return hook;
    });
    const fold = merged([box(0.42, 0.07, 0.5, WHITE, {}, 0.03)]);
    this.folds = new Copies(fold, materials.toy, PILES * PILE_HEIGHT);
    this.folds.mesh.castShadow = true;
    this.object.add(standing(rack(), materials.toy), ...this.hung, this.folds.mesh);
  }

  override arrange({ shirts }: PlaceOptions): void {
    const folds = shirts.for === "crew" ? CREW_FOLDS : Math.ceil(shirts.count / SHIRTS_PER_FOLD);
    this.wanted = Math.min(PILES * PILE_HEIGHT, folds);
  }

  override dress({ accent }: Dress): void {
    const colors = [accent, CREAM, MINT, YELLOW, SLATE].map((color) => new Color(color));
    for (let i = 0; i < PILES * PILE_HEIGHT; i++) this.folds.tint(i, colors[i % PILES]!);
    this.folds.commit();
  }

  override step({ dt, time }: Tick): void {
    this.hung.forEach((hook, i) => {
      hook.rotation.x = Math.sin(time * 1.7 + i * 0.9) * 0.16 + 0.05;
      hook.rotation.z = Math.sin(time * 1.1 + i * 1.7) * 0.05;
    });
    if (this.shown === this.wanted) return;
    // De a varias por cuadro: 60 poleras se apilan en menos de un segundo.
    const change = Math.min(Math.abs(this.wanted - this.shown), Math.max(1, Math.round(dt * 70)));
    this.shown += Math.sign(this.wanted - this.shown) * change;
    this.pile();
  }

  private pile(): void {
    for (let i = 0; i < PILES * PILE_HEIGHT; i++) {
      if (i >= this.shown) {
        this.folds.hide(i);
        continue;
      }
      const layer = Math.floor(i / PILES);
      this.folds.put(i, { x: -1.12 + (i % PILES) * 0.56, y: 0.78 + layer * 0.075, z: 0.55, ry: Math.sin(i * 7) * 0.07 });
    }
    this.folds.commit();
  }
}
