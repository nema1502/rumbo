// Una bandera de tela que ondea de verdad: en cada cuadro se mueven sus vértices, más cuanto más lejos del mástil.
import { Mesh, PlaneGeometry, type BufferAttribute, type InterleavedBufferAttribute, type Material } from "three";
import { between } from "./random.ts";

export interface FlagSize {
  width: number;
  height: number;
  /** En cuántas partes se dobla a lo largo. */
  folds?: number;
  /** Qué tan rápido ondea. Una grande va más lenta. */
  speed?: number;
}

export class Flag {
  /** Cuelga hacia +x desde el mástil, que está en su origen. */
  readonly mesh: Mesh<PlaneGeometry, Material>;
  private readonly width: number;
  private readonly speed: number;
  private readonly rest: Float32Array;
  private readonly points: BufferAttribute | InterleavedBufferAttribute;
  /** Cada una a su ritmo: dos banderas iguales al lado se notan. */
  private readonly offset = between(0, 9);

  constructor(material: Material, { width, height, folds = 7, speed = 1 }: FlagSize) {
    const cloth = new PlaneGeometry(width, height, folds, 2).translate(width / 2, 0, 0);
    this.mesh = new Mesh(cloth, material);
    this.mesh.castShadow = true;
    this.width = width;
    this.speed = speed;
    this.points = cloth.getAttribute("position");
    this.rest = Float32Array.from(this.points.array);
  }

  step(time: number): void {
    const t = (time + this.offset) * this.speed;
    for (let i = 0; i < this.points.count; i++) {
      const y = this.rest[i * 3 + 1]!;
      // De 0, contra el mástil, a 1, en la punta.
      const loose = this.rest[i * 3]! / this.width;
      const wave = Math.sin(t * 5.2 - loose * 4.6) * 0.18 * loose;
      const sag = Math.sin(t * 4 - loose * 2.8) * 0.045 * loose - loose * loose * 0.07;
      this.points.setZ(i, wave * this.width);
      this.points.setY(i, y + sag * this.width);
    }
    this.points.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
