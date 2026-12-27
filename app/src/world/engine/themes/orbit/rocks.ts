// Piedras del espacio: los pedacitos que flotan alrededor del asteroide, y la roca donde se apoya la ciudad de atrás.
import { Color, IcosahedronGeometry, type BufferGeometry, type InstancedMesh } from "three";
import { Copies, type CopyPose } from "../../kit/copies.ts";
import type { Materials } from "../../kit/materials.ts";
import { polar, TAU } from "../../kit/math.ts";
import { LEAF_LIGHT, WHITE, type Paint } from "../../kit/palette.ts";
import { between, fraction } from "../../kit/random.ts";
import { ball, merged, painted, type Placement } from "../../kit/shapes.ts";
import type { Tick } from "../../kit/tick.ts";

const MOON = "#CDC4E0";
const COLORS = ["#9A8FBC", "#7F74A6", "#B5ABD2"];
const COUNT = 34;

/** Una piedra: una bola de pocas caras con cada esquina hundida o salida. La misma `seed` da siempre la misma. */
function boulder(radius: number, seed: number, paint: Paint, at: Placement = {}): BufferGeometry {
  const shape = new IcosahedronGeometry(radius, 1);
  const points = shape.getAttribute("position");
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
    // Sale de dónde está la esquina: las caras que la comparten la mueven igual, y no se abren.
    const chip = fraction(Math.sin((x * 12.9 + y * 78.2 + z * 37.7) / radius + seed) * 437.5);
    const size = 0.74 + 0.4 * chip;
    points.setXYZ(i, x * size, y * size, z * size);
  }
  shape.computeVertexNormals();
  return painted(shape, paint, at);
}

/** La roca de la ciudad: pasto arriba, arena en el borde y piedra colgando. */
export const floatingRock = (): BufferGeometry[] => [
  ball(1, MOON, { sx: 2.5, sy: 0.3, sz: 1.7 }),
  ball(0.95, LEAF_LIGHT, { y: 0.14, sx: 2.2, sy: 0.32, sz: 1.45 }),
  boulder(1.05, 3, "#8A7FAE", { y: -0.85, sx: 1.9, sy: 1.15, sz: 1.3 }),
  boulder(0.7, 8, "#6B6094", { x: 0.25, y: -1.75, sx: 1.25, sy: 1.3 }),
];

export class Debris {
  readonly mesh: InstancedMesh;
  private readonly rocks: Copies;
  private readonly poses: CopyPose[];

  constructor(materials: Materials) {
    this.rocks = new Copies(merged([boulder(1, 1, WHITE)]), materials.toy, COUNT);
    this.mesh = this.rocks.mesh;
    this.poses = Array.from({ length: COUNT }, (_, i) => {
      // Abajo del puente y del polvo: ninguna se cruza con nada.
      const place = { ...polar(between(0, TAU), between(13, 18.2)), y: between(-7.5, -1.6) };
      this.rocks.tint(i, new Color(COLORS[i % COLORS.length]));
      return { ...place, rx: between(0, TAU), ry: between(0, TAU), size: 0.1 + 0.42 * Math.random() ** 2.4 };
    });
  }

  step({ time }: Tick): void {
    // Dan la vuelta todas juntas, muy despacio, y cada una gira sobre sí misma.
    this.mesh.rotation.y = time * 0.012;
    this.poses.forEach((pose, i) => {
      const spin = time * (0.06 + 0.03 * (i % 5));
      this.rocks.put(i, { ...pose, y: pose.y + Math.sin(time * 0.5 + i) * 0.12, rx: (pose.rx ?? 0) + spin });
    });
    this.rocks.commit();
  }
}
