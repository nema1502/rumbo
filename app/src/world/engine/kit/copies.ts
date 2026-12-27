// Muchas copias de una misma forma en un solo dibujo: las tablas del puente, las monedas, los papelitos, los faroles.
import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, Object3D, type BufferGeometry, type Material } from "three";

/** Dónde va una copia, cómo está girada y de qué tamaño. */
export interface CopyPose {
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
  size?: number;
  /** Cuánto se aplasta: un papelito es un cubo muy aplastado. */
  flatten?: number;
}

const HIDDEN = new Matrix4().makeScale(0, 0, 0);

export class Copies {
  readonly mesh: InstancedMesh;
  private readonly pose = new Object3D();
  private recolored = false;

  constructor(geometry: BufferGeometry, material: Material, count: number) {
    this.mesh = new InstancedMesh(geometry, material, count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // Se mueven por todos lados, y three las dejaría de dibujar cuando sale de la pantalla el lugar donde nacieron.
    this.mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) this.hide(i);
  }

  put(index: number, { x, y, z, rx = 0, ry = 0, rz = 0, size = 1, flatten = 1 }: CopyPose): void {
    this.pose.position.set(x, y, z);
    this.pose.rotation.set(rx, ry, rz);
    this.pose.scale.set(size, size * flatten, size);
    this.pose.updateMatrix();
    this.mesh.setMatrixAt(index, this.pose.matrix);
  }

  hide(index: number): void {
    this.mesh.setMatrixAt(index, HIDDEN);
  }

  tint(index: number, color: Color): void {
    this.mesh.setColorAt(index, color);
    this.recolored = true;
  }

  /** Manda a la placa lo que cambió. */
  commit(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.recolored && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.recolored = false;
  }
}
