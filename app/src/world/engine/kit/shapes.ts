// Las formas de juguete con que se arma todo: cajas redondeadas, cilindros, bolas y torneados. El color va en cada
// vértice, así un lugar entero, con todas sus piezas, se junta en una sola malla y se dibuja de una vez.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clamp, TAU } from "./math.ts";
import type { Paint } from "./palette.ts";

/** Dónde va una pieza. Primero se estira, después se gira y al final se corre a su lugar. */
export interface Placement {
  x?: number;
  y?: number;
  z?: number;
  /** Los giros, en radianes. */
  rx?: number;
  ry?: number;
  rz?: number;
  /** Cuánto se estira en cada eje. */
  sx?: number;
  sy?: number;
  sz?: number;
}

export function placed(geometry: BufferGeometry, at: Placement): BufferGeometry {
  if (at.sx || at.sy || at.sz) geometry.scale(at.sx ?? 1, at.sy ?? 1, at.sz ?? 1);
  if (at.rx) geometry.rotateX(at.rx);
  if (at.rz) geometry.rotateZ(at.rz);
  if (at.ry) geometry.rotateY(at.ry);
  return geometry.translate(at.x ?? 0, at.y ?? 0, at.z ?? 0);
}

/** Pinta una forma y la lleva a su lugar. Las deja a todas con los mismos datos por vértice, para poder juntarlas. */
export function painted(shape: BufferGeometry, paint: Paint, at: Placement = {}): BufferGeometry {
  const geometry = shape.index ? shape.toNonIndexed() : shape;
  geometry.deleteAttribute("uv");
  const count = geometry.getAttribute("position").count;
  const fixed = typeof paint === "string" ? new Color(paint) : new Color().setScalar(paint.white);
  const color = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) fixed.toArray(color, i * 3);
  const accent = new Float32Array(count).fill(typeof paint === "string" ? 0 : paint.strength);
  geometry.setAttribute("color", new BufferAttribute(color, 3));
  geometry.setAttribute("accent", new BufferAttribute(accent, 1));
  return placed(geometry, at);
}

/** Una caja con los bordes redondeados, apoyada en `y`. */
export function box(width: number, height: number, depth: number, paint: Paint, at: Placement = {}, corner = 0.07): BufferGeometry {
  // Una esquina más grande que media caja la da vuelta.
  const radius = Math.min(corner, width / 2.01, height / 2.01, depth / 2.01);
  const shape = new RoundedBoxGeometry(width, height, depth, 2, radius);
  return painted(shape, paint, { ...at, y: (at.y ?? 0) + height / 2 });
}

/** Una caja de doce triángulos, para lo que se repite de a cientos. */
export function plainBox(width: number, height: number, depth: number, paint: Paint, at: Placement = {}): BufferGeometry {
  return painted(new BoxGeometry(width, height, depth), paint, { ...at, y: (at.y ?? 0) + height / 2 });
}

/** Un cilindro apoyado en `y`, con el ancho de arriba y el de abajo. */
export function cylinder(top: number, bottom: number, height: number, paint: Paint, at: Placement = {}, sides = 20): BufferGeometry {
  return painted(new CylinderGeometry(top, bottom, height, sides), paint, { ...at, y: (at.y ?? 0) + height / 2 });
}

/** El mismo cilindro, pero `y` es su centro: para lo que va acostado o colgado. */
export function rod(radius: number, length: number, paint: Paint, at: Placement = {}, sides = 8): BufferGeometry {
  return painted(new CylinderGeometry(radius, radius, length, sides), paint, at);
}

export function cone(radius: number, height: number, paint: Paint, at: Placement = {}, sides = 20): BufferGeometry {
  return painted(new ConeGeometry(radius, height, sides), paint, { ...at, y: (at.y ?? 0) + height / 2 });
}

export function sphere(radius: number, paint: Paint, at: Placement = {}, sides = 16): BufferGeometry {
  return painted(new SphereGeometry(radius, sides, Math.round(sides * 0.7)), paint, at);
}

/** Una bola facetada, para copas de árbol y masas. Con `detail` 1 lleva un cuarto de los triángulos. */
export function ball(radius: number, paint: Paint, at: Placement = {}, detail = 2): BufferGeometry {
  return painted(new IcosahedronGeometry(radius, detail), paint, at);
}

export function ring(radius: number, tube: number, paint: Paint, at: Placement = {}, sides = 28, arc = TAU): BufferGeometry {
  return painted(new TorusGeometry(radius, tube, 8, sides, arc), paint, at);
}

/** Un perfil que da la vuelta entera, como en un torno. Cada punto es [a cuánto del eje, a qué altura]. */
export function lathe(profile: readonly (readonly [number, number])[], paint: Paint, at: Placement = {}, sides = 24): BufferGeometry {
  return painted(new LatheGeometry(profile.map(([radius, height]) => new Vector2(radius, height)), sides), paint, at);
}

/** Un punto de un contorno plano. */
export type Corner = readonly [x: number, y: number];

/**
 * Una figura plana con espesor, de `z` 0 a `depth`. El contorno va en contra del reloj y no puede tener entradas: una
 * figura con entradas se arma con varias.
 */
export function prism(outline: readonly Corner[], depth: number, paint: Paint, at: Placement = {}): BufferGeometry {
  const corners: number[] = [];
  const triangle = (...points: [Corner, number][]): void => points.forEach(([[x, y], z]) => corners.push(x, y, z));
  const [first, ...others] = outline;
  others.slice(1).forEach((corner, i) => {
    triangle([first!, depth], [others[i]!, depth], [corner, depth]);
    triangle([first!, 0], [corner, 0], [others[i]!, 0]);
  });
  outline.forEach((corner, i) => {
    const next = outline[(i + 1) % outline.length]!;
    triangle([corner, 0], [next, 0], [next, depth]);
    triangle([corner, 0], [next, depth], [corner, depth]);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners), 3));
  geometry.computeVertexNormals();
  return painted(geometry, paint, at);
}

/** El mismo contorno, del otro lado del eje. */
export const mirrored = (outline: readonly Corner[]): Corner[] => outline.map(([x, y]): Corner => [-x, y]).reverse();

/** Lo que lleva cada vértice, y cuántos números ocupa. */
const ATTRIBUTES = { position: 3, normal: 3, color: 3, accent: 1 };

/** Todas las piezas en una sola geometría: sus vértices, uno atrás del otro. */
export function merged(parts: readonly BufferGeometry[]): BufferGeometry {
  const geometry = new BufferGeometry();
  const total = parts.reduce((sum, part) => sum + part.getAttribute("position").count, 0);
  for (const [name, size] of Object.entries(ATTRIBUTES)) {
    const joined = new Float32Array(total * size);
    let offset = 0;
    for (const part of parts) {
      const { array } = part.getAttribute(name);
      joined.set(array, offset);
      offset += array.length;
    }
    geometry.setAttribute(name, new BufferAttribute(joined, size));
  }
  return geometry;
}

const CONTACT_SHADE = 0.74;
const CONTACT_HEIGHT = 0.75;

/** Oscurece apenas lo que está cerca del piso, para que se sienta apoyado. */
export function grounded(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute("position");
  const color = geometry.getAttribute("color");
  const accent = geometry.getAttribute("accent");
  for (let i = 0; i < position.count; i++) {
    const shade = CONTACT_SHADE + (1 - CONTACT_SHADE) * clamp(position.getY(i) / CONTACT_HEIGHT, 0, 1);
    color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade);
    accent.setX(i, accent.getX(i) * shade);
  }
  return geometry;
}

export function solid(geometry: BufferGeometry, material: Material): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Lo que se apoya en el piso: sus piezas en una sola malla, un poco más oscuras abajo. */
export const standing = (parts: readonly BufferGeometry[], material: Material): Mesh => solid(grounded(merged(parts)), material);

/** Lo que flota, cuelga o va arriba de otra cosa. */
export const floating = (parts: readonly BufferGeometry[], material: Material): Mesh => solid(merged(parts), material);
