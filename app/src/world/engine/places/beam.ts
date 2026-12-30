// Un haz de luz que se apaga con la distancia: el del faro y los de los reflectores. Solo se ve cuando hay noche.
import { BufferAttribute, DoubleSide, Mesh, MeshBasicMaterial, type BufferGeometry, type Object3D } from "three";
import { GLOW } from "../kit/materials.ts";
import { clamp } from "../kit/math.ts";

/** `shape` sale del foco, que está en el origen, hacia abajo o hacia el costado. `length` es hasta dónde llega. */
export function beam(shape: BufferGeometry, length: number, color: string): Mesh<BufferGeometry, MeshBasicMaterial> {
  const position = shape.getAttribute("position");
  const glow = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const away = Math.max(Math.abs(position.getX(i)), Math.abs(position.getY(i))) / length;
    const strength = (1 - clamp(away, 0, 1)) ** 1.6;
    glow.fill(strength, i * 3, i * 3 + 3);
  }
  shape.setAttribute("color", new BufferAttribute(glow, 3));
  const ray = new Mesh(shape, new MeshBasicMaterial({ color, vertexColors: true, side: DoubleSide, opacity: 0, ...GLOW }));
  ray.userData.isRay = true;
  return ray;
}

export const isRay = (part: Object3D): part is Mesh<BufferGeometry, MeshBasicMaterial> => part.userData.isRay === true;
