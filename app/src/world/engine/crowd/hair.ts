// Los nueve peinados. Cada uno sale de un casquete apoyado en la cabeza, tirado hacia atrás para que se vea la cara.
import { SphereGeometry, type BufferGeometry } from "three";
import { TAU } from "../kit/math.ts";
import { WHITE, YELLOW, type Paint } from "../kit/palette.ts";
import { ball, cone, cylinder, lathe, merged, painted, plainBox, ring } from "../kit/shapes.ts";
import { HEAD_HEIGHT, type PartSpec } from "./parts.ts";
import type { HairStyle } from "./wardrobe.ts";

const LOW = 1;
const SIDES = [-1, 1] as const;

/** `coverage` es qué parte de la cabeza tapa, y `tilt` cuánto se inclina hacia atrás. */
const cap = (radius: number, tilt: number, coverage = 0.52, paint: Paint = WHITE): BufferGeometry =>
  painted(new SphereGeometry(radius, 13, 7, 0, TAU, 0, Math.PI * coverage), paint, { y: HEAD_HEIGHT, z: -0.012, rx: tilt });

const CURLS = [
  [0, 0.19, 0.03],
  [0.14, 0.15, 0.04],
  [-0.14, 0.15, 0.04],
  [0.21, 0.03, -0.05],
  [-0.21, 0.03, -0.05],
  [0.1, 0.17, -0.13],
  [-0.1, 0.17, -0.13],
  [0, 0.03, -0.21],
  [0.15, -0.06, -0.15],
  [-0.15, -0.06, -0.15],
] as const;

const braid = (side: number): BufferGeometry[] => [
  ...[0, 1, 2].map((i) =>
    ball(0.058 - i * 0.006, WHITE, { x: side * (0.19 + i * 0.012), y: HEAD_HEIGHT - 0.16 - i * 0.095, z: -0.1 + i * 0.02 }, LOW),
  ),
  ball(0.034, YELLOW, { x: side * 0.225, y: HEAD_HEIGHT - 0.43, z: -0.055 }, LOW),
];

const bun = () => merged([cap(0.244, -0.42), ball(0.11, WHITE, { y: HEAD_HEIGHT + 0.24, z: -0.1 }, LOW)]);

const long = () => merged([cap(0.247, -0.36), ball(0.2, WHITE, { y: HEAD_HEIGHT - 0.14, z: -0.13, sy: 1.25, sx: 1.12 }, LOW)]);

const visorCap = () =>
  merged([cap(0.25, -0.12), cylinder(0.18, 0.18, 0.028, WHITE, { y: HEAD_HEIGHT + 0.03, z: 0.19, sz: 0.85 }, 14)]);

const braids = () => merged([cap(0.244, -0.4), ...SIDES.flatMap(braid)]);

const hat = () =>
  merged([
    cylinder(0.4, 0.4, 0.028, WHITE, { y: HEAD_HEIGHT + 0.085 }, 22),
    lathe([[0.24, 0], [0.235, 0.12], [0.19, 0.19], [0.1, 0.2], [0, 0.17]], WHITE, { y: HEAD_HEIGHT + 0.09 }, 18),
    cylinder(0.246, 0.246, 0.045, "#6B4A35", { y: HEAD_HEIGHT + 0.1 }, 18),
    // El pelo que asoma por abajo del ala
    cap(0.236, -0.55, 0.62, "#4A3527"),
  ]);

const curls = () => merged([cap(0.238, -0.42), ...CURLS.map(([x, y, z]) => ball(0.095, WHITE, { x, y: HEAD_HEIGHT + y, z }, LOW))]);

const headscarf = () =>
  merged([
    cap(0.252, -0.62, 0.62),
    lathe([[0.24, 0.02], [0.25, 0.1], [0.19, 0.2], [0.13, 0.22]], WHITE, { y: 0.5 }, 16),
    ball(0.15, WHITE, { y: HEAD_HEIGHT - 0.17, z: -0.09, sx: 1.35 }, LOW),
  ]);

/** El gorro de lana del altiplano, con sus orejeras y su pompón. */
const chullo = () =>
  merged([
    cap(0.25, -0.3),
    ring(0.236, 0.02, YELLOW, { y: HEAD_HEIGHT + 0.035, rx: Math.PI / 2 - 0.3 }, 14),
    cone(0.13, 0.2, WHITE, { y: HEAD_HEIGHT + 0.2, z: -0.06 }, 12),
    ball(0.05, YELLOW, { y: HEAD_HEIGHT + 0.41, z: -0.06 }, LOW),
    ...SIDES.map((side) => plainBox(0.05, 0.2, 0.12, WHITE, { x: side * 0.232, y: HEAD_HEIGHT - 0.2, z: -0.02 })),
  ]);

export const HAIR_PARTS: readonly PartSpec<HairStyle>[] = [
  { name: "short", shape: () => cap(0.242, -0.42) },
  { name: "bun", shape: bun },
  { name: "long", shape: long },
  { name: "cap", shape: visorCap },
  { name: "braids", shape: braids },
  { name: "hat", shape: hat },
  { name: "curls", shape: curls },
  { name: "headscarf", shape: headscarf },
  { name: "chullo", shape: chullo },
];
