// Una bandera de tela que ondea de verdad: en cada cuadro se mueven sus vértices, más cuanto más lejos del mástil.
import { Mesh, PlaneGeometry, type BufferAttribute, type InterleavedBufferAttribute, type Material } from "three";
import { between } from "./random.ts";

export class Flag {
  readonly mesh: Mesh<PlaneGeometry, Material>;
  private readonly width: number;
  private readonly rest: Float32Array;
  private readonly points: BufferAttribute | InterleavedBufferAttribute;
  /** Cada una a su ritmo: dos banderas iguales al lado se notan. */
  private readonly offset = between(0, 9);

  constructor(material: Material, width = 0.7, height = 0.42) {
    const cloth = new PlaneGeometry(width, height, 7, 2).translate(width / 2, 0, 0);
    this.mesh = new Mesh(cloth, material);
    this.mesh.castShadow = true;
    this.width = width;
    this.points = cloth.getAttribute("position");
    this.rest = Float32Array.from(this.points.array);
  }

  step(time: number): void {
    const t = time + this.offset;
    for (let i = 0; i < this.points.count; i++) {
      const x = this.rest[i * 3]!;
      const y = this.rest[i * 3 + 1]!;
      const loose = x / this.width;
      this.points.setZ(i, Math.sin(t * 5.2 - x * 6.5) * 0.13 * loose);
      this.points.setY(i, y - loose * loose * 0.05 + Math.sin(t * 4 - x * 4) * 0.03 * loose);
    }
    this.points.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
