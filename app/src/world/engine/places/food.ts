// La mesa de la comida. Lo que hay arriba depende de qué se sirve, y la salteña grande del techo es su cartel: se reconoce
// desde el fondo de la sala.
import { SphereGeometry, type BufferGeometry, type Mesh } from "three";
import type { MealId, PlaceOptions } from "../../types.ts";
import type { Materials } from "../kit/materials.ts";
import { approach } from "../kit/math.ts";
import { ACCENT, CREAM, INK, LEAF_LIGHT, ORANGE, SLATE, STONE, WHITE, WOOD, WOOD_DARK, YELLOW } from "../kit/palette.ts";
import { ball, box, cylinder, floating, painted, placed, ring, sphere, standing } from "../kit/shapes.ts";
import type { Tick } from "../kit/tick.ts";
import { awning } from "./awning.ts";
import { PlaceModel, type CrewSpot } from "./model.ts";
import { Smoke } from "./smoke.ts";

type Serving = MealId | "dinner";
const TABLE_TOP = 0.84;

const stall = (): BufferGeometry[] => [
  box(3.7, 0.12, 1.15, WHITE, { y: 0.72 }, 0.06),
  box(3.74, 0.34, 1.2, CREAM, { y: 0.47 }, 0.05),
  ...[-1.6, 1.6].flatMap((x) => [-0.42, 0.42].map((z) => cylinder(0.06, 0.06, 0.5, WOOD_DARK, { x, z }, 8))),
  // El mantel a rayas
  ...Array.from({ length: 7 }, (_, i) => box(0.24, 0.35, 1.22, ACCENT, { x: -1.62 + i * 0.54, y: 0.465 }, 0.03)),
  // Los parantes: atrás más altos, para que el toldo caiga
  ...[-1.75, 1.75].flatMap((x) => [
    cylinder(0.055, 0.055, 2.3, SLATE, { x, z: -1.1 }, 8),
    cylinder(0.055, 0.055, 1.95, SLATE, { x, z: 0.2 }, 8),
  ]),
  ...awning({ width: 3.9, depth: 1.75, drop: 0.5, stripes: 8 }, ACCENT, CREAM, { y: 2.2, z: -0.45 }),
];

/** Una salteña, con su repulgue. */
const saltena = (size: number): BufferGeometry[] => [
  ball(0.5 * size, "#E3A24C", { sx: 1.35, sy: 0.74, sz: 0.62 }),
  ...Array.from({ length: 9 }, (_, i) => {
    const angle = 0.32 + (i / 8) * 2.5;
    const x = Math.cos(angle) * 0.66 * size;
    return ball(0.115 * size, i % 2 ? "#C77F2E" : "#D58F3A", { x, y: Math.sin(angle) * 0.37 * size, sz: 0.8 });
  }),
];

/** Cada cosa que se puede servir, con su sitio en la mesa. */
const SERVINGS: Record<Serving, () => BufferGeometry[]> = {
  breakfast: () => [
    box(0.62, 0.05, 0.5, WOOD, { x: -1.4, y: TABLE_TOP }, 0.02),
    ...[0, 1, 2, 3, 4].map((i) => {
      const color = i % 2 ? "#E8B567" : "#D99B4A";
      return ball(0.12, color, { x: -1.58 + (i % 3) * 0.18, y: i > 2 ? 1.07 : 0.95, z: i % 2 ? 0.1 : -0.08, sy: 0.75 });
    }),
  ],
  lunch: () => [
    cylinder(0.4, 0.34, 0.42, SLATE, { x: -0.1, y: TABLE_TOP }),
    cylinder(0.35, 0.35, 0.04, YELLOW, { x: -0.1, y: 1.24 }),
    ring(0.4, 0.04, INK, { x: -0.1, y: 1.26, rx: Math.PI / 2 }),
    ball(0.09, ORANGE, { x: -0.2, y: 1.3 }),
    ball(0.09, LEAF_LIGHT, { x: 0.05, y: 1.3, z: 0.1 }),
    cylinder(0.02, 0.02, 0.6, WOOD_DARK, { x: 0.12, y: 1.2, rz: -0.5 }, 6),
  ],
  snack: () => [
    cylinder(0.4, 0.34, 0.07, WHITE, { x: 0.8, y: TABLE_TOP }),
    ...saltena(0.32).map((part) => placed(part, { x: 0.68, y: 0.99, z: 0.12, ry: 0.4 })),
    ...saltena(0.32).map((part) => placed(part, { x: 0.98, y: 0.99, z: -0.04, ry: -0.5 })),
    ...saltena(0.32).map((part) => placed(part, { x: 0.8, y: 1.18, z: 0.02, ry: 0.1 })),
  ],
  dinner: () => [
    cylinder(0.3, 0.3, 0.04, STONE, { x: 1.45, y: TABLE_TOP }),
    painted(new SphereGeometry(0.27, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), STONE, { x: 1.45, y: 0.88 }),
    sphere(0.05, YELLOW, { x: 1.45, y: 1.18 }, 8),
  ],
};

const signboard = (): BufferGeometry[] => [
  ...saltena(1.15).map((part) => placed(part, { y: 0.5 })),
  ...[-0.35, 0.35].map((x) => cylinder(0.04, 0.04, 0.35, SLATE, { x }, 6)),
];

export class Food extends PlaceModel {
  override readonly crew: readonly CrewSpot[] = [
    { x: -0.55, z: -0.95, heading: 0 },
    { x: 0.95, z: -0.95, heading: 0 },
  ];
  private readonly servings: { id: Serving; mesh: Mesh; shown: number }[];
  private readonly signboard: Mesh;
  private readonly steam = new Smoke(3);
  private served: ReadonlySet<Serving> = new Set();
  /** Cuánto le queda del bamboleo de cuando la tocan. */
  private wobble = 0;

  constructor(materials: Materials) {
    super();
    this.servings = (["breakfast", "lunch", "snack", "dinner"] as const).map((id) => ({
      id,
      mesh: floating(SERVINGS[id](), materials.toy),
      shown: 0,
    }));
    this.signboard = floating(signboard(), materials.toy);
    this.signboard.position.set(0, 2.42, -0.55);
    this.steam.mesh.position.set(-0.1, 1.35, 0);
    this.object.add(standing(stall(), materials.toy), this.signboard, this.steam.mesh);
    this.object.add(...this.servings.map((serving) => serving.mesh));
  }

  override arrange({ food }: PlaceOptions): void {
    this.served = new Set<Serving>(food.dinner === "no" ? food.meals : [...food.meals, "dinner"]);
  }

  override poke(): void {
    this.wobble = 1;
  }

  override step({ dt, time }: Tick): void {
    this.wobble = Math.max(0, this.wobble - dt * 1.3);
    this.signboard.rotation.z = Math.sin(time * 1.3) * 0.05 + Math.sin(this.wobble * 14) * this.wobble * 0.3;
    for (const serving of this.servings) {
      const target = this.served.has(serving.id) ? 1 : 0;
      serving.shown += (target - serving.shown) * approach(9, dt);
      serving.mesh.visible = serving.shown > 0.02;
      // Crece desde la mesa, no desde el piso.
      serving.mesh.scale.y = Math.max(0.001, serving.shown);
      serving.mesh.position.y = (1 - serving.shown) * TABLE_TOP;
    }
    this.steam.mesh.visible = this.served.has("lunch");
    this.steam.step(time);
  }
}
