// Lo que crece alrededor de los lugares, igual en los dos mundos: el tajibo amarillo y el toborochi, el árbol panzón de
// copa rosada, son de Santa Cruz, y se los lleva también al espacio.
import type { BufferGeometry, Object3D } from "three";
import type { Materials } from "../kit/materials.ts";
import { TAU } from "../kit/math.ts";
import { LEAF, LEAF_LIGHT, ORANGE, STONE, STONE_LIGHT, WOOD, WOOD_DARK, YELLOW } from "../kit/palette.ts";
import { ball, cylinder, lathe, sphere, standing } from "../kit/shapes.ts";
import type { PlantKind } from "./theme.ts";

const PINK_BARK = "#9A9378";
const YELLOW_LIGHT = "#F9D67E";
const PINK_LIGHT = "#F9C6C2";

const yellowTree = (): BufferGeometry[] => [
  cylinder(0.09, 0.15, 1.1, WOOD_DARK, {}, 8),
  cylinder(0.05, 0.07, 0.6, WOOD_DARK, { x: 0.16, y: 0.75, rz: -0.6 }, 6),
  ball(0.55, YELLOW, { y: 1.65, sy: 0.82 }),
  ball(0.4, YELLOW_LIGHT, { x: 0.46, y: 1.38, z: 0.1, sy: 0.85 }),
  ball(0.38, "#EBB23C", { x: -0.42, y: 1.36, z: -0.1, sy: 0.85 }),
  ball(0.33, YELLOW_LIGHT, { x: 0.02, y: 1.42, z: 0.42, sy: 0.8 }),
];

const pinkTree = (): BufferGeometry[] => [
  lathe([[0, 0], [0.17, 0], [0.3, 0.25], [0.34, 0.5], [0.24, 0.85], [0.11, 1.15], [0, 1.18]], PINK_BARK, {}, 14),
  cylinder(0.035, 0.06, 0.55, PINK_BARK, { x: 0.14, y: 0.95, rz: -0.7 }, 6),
  cylinder(0.035, 0.06, 0.5, PINK_BARK, { x: -0.12, y: 0.95, rz: 0.7 }, 6),
  ball(0.46, "#F2A3A6", { y: 1.62, sy: 0.72 }),
  ball(0.36, PINK_LIGHT, { x: 0.44, y: 1.44, z: 0.08, sy: 0.75 }),
  ball(0.35, "#EC8E96", { x: -0.42, y: 1.42, z: -0.06, sy: 0.75 }),
  ball(0.28, PINK_LIGHT, { x: 0.02, y: 1.45, z: 0.4, sy: 0.7 }),
];

const bush = (): BufferGeometry[] => [
  cylinder(0.09, 0.13, 0.8, WOOD_DARK, {}, 8),
  ball(0.52, LEAF, { y: 1.25 }),
  ball(0.36, LEAF_LIGHT, { x: 0.34, y: 1.02, z: 0.16 }),
  ball(0.34, "#187660", { x: -0.32, y: 1.0, z: -0.05 }),
];

function palm(): BufferGeometry[] {
  // El tronco se curva: cada anillo va un poco más al costado que el de abajo.
  const trunk = Array.from({ length: 6 }, (_, i) => {
    const width = 0.075 - i * 0.004;
    return cylinder(width, width + 0.02, 0.34, i % 2 ? WOOD : WOOD_DARK, { x: 0.018 * i * i, y: i * 0.3 }, 7);
  });
  const leaves = Array.from({ length: 7 }, (_, i) => {
    const leaf = ball(0.5, i % 2 ? LEAF : LEAF_LIGHT, { sy: 0.12, sz: 0.3, rz: -0.42, x: 0.42 });
    return leaf.rotateY((i / 7) * TAU).translate(0.45, 1.85, 0);
  });
  const fruit = [
    sphere(0.09, ORANGE, { x: 0.54, y: 1.72, z: 0.08 }, 8),
    sphere(0.08, ORANGE, { x: 0.38, y: 1.72, z: -0.06 }, 8),
  ];
  return [...trunk, ...leaves, ...fruit];
}

const rock = (): BufferGeometry[] => [
  ball(0.3, STONE, { y: 0.1, sy: 0.7, sx: 1.2 }),
  ball(0.18, STONE_LIGHT, { x: 0.32, y: 0.05, z: 0.1, sy: 0.7 }),
];

const PLANTS: Record<PlantKind, () => BufferGeometry[]> = { palm, yellowTree, pinkTree, bush, rock };

export const createPlant = (kind: PlantKind, materials: Materials): Object3D => standing(PLANTS[kind](), materials.toy);
