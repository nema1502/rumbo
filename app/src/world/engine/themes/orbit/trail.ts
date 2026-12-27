// La estela del cohete: una cinta de luz sobre la órbita, que se afina y se apaga hacia atrás.
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial } from "three";
import { GLOW } from "../../kit/materials.ts";
import type { Point3 } from "../../kit/math.ts";

const STEPS = 30;
/** Cuánto ocupa de la vuelta, en radianes, y desde dónde sale. */
const LENGTH = 0.62;
const START = 0.12;
const WIDTH = 0.2;

export class Trail {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly pathAt: (angle: number, aside: number) => Point3;
  private readonly points = new BufferAttribute(new Float32Array((STEPS + 1) * 2 * 3), 3);

  /** `pathAt` da un punto de la órbita, y otro más afuera o más adentro. */
  constructor(pathAt: (angle: number, aside: number) => Point3) {
    this.pathAt = pathAt;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", this.points);
    geometry.setAttribute("color", new BufferAttribute(fading(), 3));
    geometry.setIndex(ribbon());
    const look = { color: "#FFD9A0", vertexColors: true, side: DoubleSide, opacity: 0.6, ...GLOW };
    this.mesh = new Mesh(geometry, new MeshBasicMaterial(look));
    this.mesh.frustumCulled = false;
  }

  /** Se acomoda atrás de quien va por ese ángulo. */
  follow(angle: number): void {
    for (let step = 0; step <= STEPS; step++) {
      const behind = step / STEPS;
      const half = WIDTH * (1 - behind * 0.8);
      [-half, half].forEach((aside, side) => {
        const { x, y, z } = this.pathAt(angle - START - behind * LENGTH, aside);
        this.points.setXYZ(step * 2 + side, x, y, z);
      });
    }
    this.points.needsUpdate = true;
  }
}

/** Cuánto brilla cada tramo: como la luz se suma, el negro es transparente. */
const fading = (): Float32Array =>
  Float32Array.from({ length: (STEPS + 1) * 2 * 3 }, (_, i) => (1 - Math.floor(i / 6) / STEPS) ** 1.8);

/** Dos triángulos por tramo. */
const ribbon = (): number[] =>
  Array.from({ length: STEPS }, (_, step) => [0, 1, 2, 1, 3, 2].map((corner) => step * 2 + corner)).flat();
