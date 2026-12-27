// Lo que tiene la ciudad del evento y se ve a lo lejos: el Illimani, el Cerro Rico, la torre blanca de Sucre. Es igual en
// todos los mundos; cada uno dice sobre qué se apoya: una islita, una roca que flota.
import { Group, type BufferGeometry, type Object3D } from "three";
import type { Materials } from "../kit/materials.ts";
import { ACCENT, ACCENT_SOFT, CREAM, LEAF, LEAF_LIGHT, SLATE, WHITE, WOOD_DARK, YELLOW } from "../kit/palette.ts";
import { ball, box, cone, floating, sphere } from "../kit/shapes.ts";
import { skylineOf, type Skyline } from "./skyline.ts";
import type { PlantKind } from "./theme.ts";

const STONE_BLUE = "#9FB3C8";

/** Una casita con su techo a cuatro aguas. */
const house = (x: number, y: number, z: number, size: number, wall: string, turn = 0): BufferGeometry[] => [
  box(size, size * 0.88, size, wall, { x, y, z, ry: turn }, 0.03),
  cone(size * 0.82, size * 0.6, ACCENT, { x, y: y + size * 0.85, z, ry: turn + Math.PI / 4 }, 4),
];

function snowPeak(x: number, z: number, radius: number, height: number): BufferGeometry[] {
  const base = 0.2;
  // La nieve baja más por unos lados que por otros.
  const tongues = Array.from({ length: 4 }, (_, i) => {
    const angle = i * 1.7 + 0.4;
    const out = radius * 0.46;
    return cone(radius * 0.17, height * 0.2, WHITE, {
      x: x + Math.cos(angle) * out,
      z: z + Math.sin(angle) * out,
      y: base + height * 0.38,
      rx: Math.PI,
      ry: angle,
    }, 5);
  });
  return [
    cone(radius, height, "#7A889A", { x, z, y: base }, 7),
    cone(radius * 0.52, height * 0.52, WHITE, { x, z, y: base + height * 0.49 }, 7),
    ...tongues,
  ];
}

const snowPeaks = (): BufferGeometry[] => [
  ...snowPeak(0, -0.1, 1.35, 3.5),
  ...snowPeak(-1.25, 0.1, 0.95, 2.5),
  ...snowPeak(1.2, 0.05, 1.0, 2.75),
];

const redMountain = (): BufferGeometry[] => [
  cone(1.75, 2.9, "#B4694A", { y: 0.2 }, 9),
  cone(0.75, 1.24, "#C98463", { y: 1.88 }, 9),
  ...house(-1.5, 0.4, 0.9, 0.46, CREAM),
  ...house(1.35, 0.4, 1.0, 0.38, WHITE),
];

const hills = (): BufferGeometry[] => [
  ball(1.3, LEAF, { x: -0.5, y: 0.35 }),
  ball(1.0, LEAF_LIGHT, { x: 0.95, y: 0.3, sy: 0.9 }),
  ...[CREAM, "#FF9265", YELLOW, WHITE, CREAM].flatMap((wall, i) =>
    house(-1.3 + i * 0.62, 0.45, 1.1 - Math.abs(i - 2) * 0.12, 0.34, wall, i),
  ),
];

const whiteTower = (): BufferGeometry[] => [
  box(2, 1, 1, WHITE, { y: 0.35 }, 0.05),
  box(2.1, 0.16, 1.1, ACCENT, { y: 1.32 }, 0.05),
  ...[-0.1, 0.45].map((x) => box(0.26, 0.42, 0.06, SLATE, { x, y: 0.7, z: 0.5 }, 0.03)),
  // La torre, con su reloj
  box(0.85, 2.3, 0.85, WHITE, { x: -0.95, y: 0.35, z: 0.1 }, 0.05),
  box(0.98, 0.14, 0.98, CREAM, { x: -0.95, y: 2.3, z: 0.1 }, 0.04),
  box(0.65, 0.6, 0.65, WHITE, { x: -0.95, y: 2.42, z: 0.1 }, 0.05),
  cone(0.56, 0.55, ACCENT, { x: -0.95, y: 3, z: 0.1, ry: Math.PI / 4 }, 4),
  sphere(0.16, YELLOW, { x: -0.95, y: 2.68, z: 0.42 }, 10),
  box(0.3, 0.5, 0.06, WOOD_DARK, { x: -0.95, y: 0.4, z: 0.53 }, 0.03),
];

/** Para una ciudad que no conocemos: un pueblito con edificios de distinta altura. */
const town = (): BufferGeometry[] => [
  ...house(-1.45, 0.38, 0.5, 0.55, CREAM, 0.2),
  ...house(1.5, 0.36, 0.55, 0.5, YELLOW, -0.3),
  ...house(-0.5, 0.42, 0.95, 0.42, WHITE, 0.1),
  ...[
    { x: -0.75, height: 1.5, wall: WHITE },
    { x: 0, height: 2.3, wall: CREAM },
    { x: 0.75, height: 1.8, wall: STONE_BLUE },
  ].flatMap(({ x, height, wall }) => [
    box(0.62, height, 0.6, wall, { x, y: 0.35, z: -0.1 }, 0.05),
    box(0.68, 0.1, 0.66, ACCENT_SOFT, { x, y: 0.35 + height, z: -0.1 }, 0.03),
    ...Array.from({ length: Math.floor(height / 0.42) }, (_, floor) =>
      box(0.4, 0.14, 0.04, SLATE, { x, y: 0.62 + floor * 0.4, z: 0.2 }, 0.01),
    ),
  ]),
];

/** Lo macizo de cada horizonte. Los árboles van aparte, porque son los mismos de la isla. */
const BUILT: Record<Skyline, () => BufferGeometry[]> = {
  trees: () => [],
  snowPeaks,
  redMountain,
  hills,
  whiteTower,
  town,
};

type Tree = readonly [kind: PlantKind, x: number, y: number, z: number, size: number];
const TREES: Partial<Record<Skyline, readonly Tree[]>> = {
  trees: [
    ["yellowTree", -1, 0.3, 0.1, 1.25],
    ["yellowTree", 0.75, 0.3, -0.2, 1.5],
    ["yellowTree", 1.5, 0.3, 0.35, 0.9],
    ["palm", -0.2, 0.3, 0.5, 1.35],
  ],
  hills: [["bush", -0.5, 1.6, 0, 0.7]],
  town: [["yellowTree", 1.15, 0.3, 0.7, 0.8]],
};

/** Una ciudad sobre su base, con las plantas de ese mundo. */
export function cityOn(
  base: readonly BufferGeometry[],
  city: string,
  materials: Materials,
  createPlant: (kind: PlantKind, materials: Materials) => Object3D,
): Object3D {
  const skyline = skylineOf(city);
  const group = new Group();
  group.add(floating([...base, ...BUILT[skyline]()], materials.toy));
  for (const [kind, x, y, z, size] of TREES[skyline] ?? []) {
    const tree = createPlant(kind, materials);
    tree.position.set(x, y, z);
    tree.scale.setScalar(size);
    group.add(tree);
  }
  return group;
}
