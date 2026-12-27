// Un toldo a rayas, con su caída y sus ondas adelante.
import { CylinderGeometry, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Paint } from "../kit/palette.ts";
import { painted, placed, type Placement } from "../kit/shapes.ts";

interface AwningShape {
  width: number;
  depth: number;
  /** Cuánto baja de atrás hacia adelante. */
  drop: number;
  stripes: number;
}

const THICKNESS = 0.07;

export function awning({ width, depth, drop, stripes }: AwningShape, first: Paint, second: Paint, at: Placement): BufferGeometry[] {
  const stripe = width / stripes;
  return Array.from({ length: stripes }, (_, i) => {
    const color = i % 2 ? first : second;
    const x = -width / 2 + stripe * (i + 0.5);
    const cloth = new RoundedBoxGeometry(stripe * 1.001, THICKNESS, Math.hypot(depth, drop), 1, 0.02);
    const scallop = new CylinderGeometry(stripe / 2, stripe / 2, THICKNESS, 10, 1, false, -Math.PI / 2, Math.PI);
    return [
      painted(cloth, color, { x, rx: Math.atan2(drop, depth) }),
      painted(scallop, color, { x, y: -drop / 2 - 0.02, z: depth / 2, rx: Math.PI / 2 }),
    ].map((part) => placed(part, at));
  }).flat();
}
