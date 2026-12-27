// Las piezas del muñeco, contadas desde sus pies y mirando hacia +z. Van casi todas en blanco: el color lo pone cada
// persona al repetirlas. Son pocas caras a propósito, porque cada una se dibuja hasta trescientas veces.
import type { BufferGeometry, Material } from "three";
import { ACCENT, LEAF_LIGHT, ORANGE, WHITE } from "../kit/palette.ts";
import { ball, cylinder, lathe, merged, plainBox, ring, rod, sphere } from "../kit/shapes.ts";

/** La altura del centro de la cabeza, y la del hombro. */
export const HEAD_HEIGHT = 0.83;
export const SHOULDER_HEIGHT = 0.53;

const EYE_COLOR = "#141014";
const CHEEK_COLOR = "#FF9D86";
const MOUTH_COLOR = "#5B2018";
const GLASSES_COLOR = "#16202F";
const TYRE_COLOR = "#22303F";
const SIDES = [-1, 1] as const;
/** Una bola con un cuarto de los triángulos. */
const LOW = 1;

const torso = () =>
  lathe([[0, 0.2], [0.19, 0.2], [0.222, 0.27], [0.205, 0.43], [0.155, 0.56], [0.08, 0.63], [0, 0.64]], WHITE, {}, 14);
const trousers = () => lathe([[0, 0.05], [0.14, 0.05], [0.185, 0.11], [0.2, 0.25], [0, 0.25]], WHITE, {}, 12);
const skirt = () => lathe([[0, 0.07], [0.3, 0.07], [0.315, 0.11], [0.215, 0.32], [0, 0.34]], WHITE, {}, 16);
/** El brazo cuelga del hombro, que es su origen: al girarlo, gira desde ahí. */
const arm = () => merged([cylinder(0.05, 0.062, 0.25, WHITE, { y: -0.24 }, 8), ball(0.062, WHITE, {}, LOW)]);
const hand = () => ball(0.056, WHITE, { y: -0.265 }, LOW);
const foot = () => ball(0.085, WHITE, { sy: 0.62, sz: 1.35, y: 0.045 }, LOW);

const head = () =>
  merged([
    sphere(0.225, WHITE, { y: HEAD_HEIGHT }, 12),
    // La nariz
    sphere(0.031, WHITE, { y: HEAD_HEIGHT - 0.018, z: 0.226 }, 6),
    ...SIDES.flatMap((side) => [
      sphere(0.05, WHITE, { x: side * 0.222, y: HEAD_HEIGHT - 0.01 }, 6),
      sphere(0.03, EYE_COLOR, { x: side * 0.084, y: HEAD_HEIGHT + 0.03, z: 0.203, sy: 1.2 }, 6),
      sphere(0.034, CHEEK_COLOR, { x: side * 0.13, y: HEAD_HEIGHT - 0.045, z: 0.172, sz: 0.45 }, 6),
    ]),
    // La sonrisa es medio anillo, dado vuelta
    ring(0.058, 0.0115, MOUTH_COLOR, { y: HEAD_HEIGHT - 0.052, z: 0.211, rz: Math.PI, rx: 0.12 }, 9, Math.PI),
  ]);

const pass = () =>
  merged([
    plainBox(0.15, 0.19, 0.025, WHITE, { y: 0.27, z: 0.222, rx: -0.1 }),
    plainBox(0.15, 0.05, 0.03, ACCENT, { y: 0.42, z: 0.208, rx: -0.1 }),
  ]);

const glasses = () =>
  merged([
    ...SIDES.map((side) => ring(0.058, 0.0105, GLASSES_COLOR, { x: side * 0.084, y: HEAD_HEIGHT + 0.03, z: 0.222 }, 12)),
    plainBox(0.05, 0.014, 0.014, GLASSES_COLOR, { y: HEAD_HEIGHT + 0.024, z: 0.232 }),
  ]);

const backpack = () =>
  merged([
    plainBox(0.27, 0.32, 0.15, WHITE, { y: 0.25, z: -0.235 }),
    plainBox(0.18, 0.13, 0.05, "#E6E6E6", { y: 0.28, z: -0.32 }),
  ]);

const wheelchair = () =>
  merged([
    ...SIDES.flatMap((side) => [
      ring(0.24, 0.022, TYRE_COLOR, { x: side * 0.27, y: 0.24, z: -0.04, ry: Math.PI / 2 }, 20),
      rod(0.03, 0.03, WHITE, { x: side * 0.27, y: 0.24, z: -0.04, rz: Math.PI / 2 }),
      ring(0.06, 0.02, TYRE_COLOR, { x: side * 0.2, y: 0.08, z: 0.26, ry: Math.PI / 2 }, 10),
    ]),
    plainBox(0.46, 0.05, 0.42, WHITE, { y: 0.17 }),
    plainBox(0.46, 0.34, 0.05, WHITE, { y: 0.26, z: -0.23 }),
    plainBox(0.34, 0.03, 0.14, "#5B6B80", { y: 0.05, z: 0.34 }),
  ]);

const plate = () =>
  merged([
    cylinder(0.16, 0.11, 0.035, WHITE, { y: 0.42, z: 0.34 }, 16),
    ball(0.085, "#D98F43", { x: -0.03, y: 0.475, z: 0.34, sx: 1.3, sy: 0.7 }, LOW),
    ball(0.045, LEAF_LIGHT, { x: 0.085, y: 0.47, z: 0.36 }, LOW),
    ball(0.035, ORANGE, { x: 0.06, y: 0.475, z: 0.29 }, LOW),
  ]);

const cup = () =>
  merged([
    cylinder(0.052, 0.04, 0.12, WHITE, { x: 0.2, y: 0.42, z: 0.3 }, 10),
    cylinder(0.055, 0.055, 0.035, ACCENT, { x: 0.2, y: 0.455, z: 0.3 }, 10),
  ]);

/** Una pieza del dibujo: su nombre, su forma, cuántas lleva cada persona y si hace sombra. */
export interface PartSpec<Name extends string> {
  name: Name;
  shape: () => BufferGeometry;
  each?: number;
  castShadow?: boolean;
  /** De qué es, si no es del material de todo lo demás. */
  material?: () => Material;
}

export type BodyPart =
  | "torso" | "trousers" | "skirt" | "head" | "arm" | "hand" | "foot"
  | "pass" | "glasses" | "backpack" | "wheelchair" | "plate" | "cup";

/** Lo que se lleva solo afuera: lo pone cada mundo (themes/). Va en la cabeza, y se saca en la puerta. */
export type GearPart = "glass" | "collar";

/** Hacen sombra solo las grandes: la de una mano no se nota, y dibujarla cuesta igual. */
export const BODY_PARTS: readonly PartSpec<BodyPart>[] = [
  { name: "torso", shape: torso, castShadow: true },
  { name: "trousers", shape: trousers, castShadow: true },
  { name: "skirt", shape: skirt, castShadow: true },
  { name: "head", shape: head, castShadow: true },
  { name: "arm", shape: arm, each: 2 },
  { name: "hand", shape: hand, each: 2 },
  { name: "foot", shape: foot, each: 2 },
  { name: "pass", shape: pass },
  { name: "glasses", shape: glasses },
  { name: "backpack", shape: backpack },
  { name: "wheelchair", shape: wheelchair, castShadow: true },
  { name: "plate", shape: plate },
  { name: "cup", shape: cup },
];
