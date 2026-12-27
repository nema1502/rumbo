// La isla dibujada se mira de frente y desde arriba: lo que está en el piso se achata y lo que tiene altura sube. Acá se
// pasa de las medidas de la isla (places.ts) a las del papel, y nada más.
import { PLACES, placePoint } from "../places.ts";
import type { PlaceId } from "../types.ts";

export interface Point {
  x: number;
  y: number;
}

/** El papel. El 0, 0 es el centro de la isla, y arriba sobra lugar para la bandera. */
export const VIEW = { x: -222, y: -176, width: 444, height: 332 } as const;

/** Lo que mide en el papel una unidad de la isla. */
export const UNIT = 12;
/** Cuánto se achata el piso por mirarlo inclinado. */
export const TILT = 0.66;
/** Lo que sube en el papel una unidad de altura. */
const RISE = 9;

/** El aro de la brújula, en el papel: va más cerca de la isla que en el motor, para que la isla se vea grande. */
export const RING = { outer: 208, inner: 187 } as const;
/** Hacia dónde apunta la aguja de la marca, en grados desde el norte: ahí está plantada la bandera del evento. */
export const HEADING = 35;

export function onPaper(x: number, z: number, height = 0): Point {
  return { x: x * UNIT, y: z * UNIT * TILT - height * RISE };
}

export function placeOnPaper(id: PlaceId): Point {
  const { x, z } = placePoint(id);
  return onPaper(x, z);
}

/** Un punto de un círculo acostado: el rumbo va en grados desde el norte, que está al fondo, como en una brújula. */
export function bearing(degrees: number, radius: number): Point {
  const radians = (degrees * Math.PI) / 180;
  return { x: Math.sin(radians) * radius, y: -Math.cos(radians) * radius * TILT };
}

/** De dónde cuelga el cartel de un lugar, en porcentajes del dibujo: así vale para cualquier tamaño. */
export function signSpot(id: PlaceId): Point {
  const { x, y } = placeOnPaper(id);
  const top = y - PLACES[id].height * RISE;
  return { x: ((x - VIEW.x) / VIEW.width) * 100, y: ((top - VIEW.y) / VIEW.height) * 100 };
}

/** Un decimal alcanza para un dibujo y achica lo que viaja. */
export const round = (value: number): number => Math.round(value * 10) / 10;

/** Una curva cerrada y suave: pasa por el medio de cada par de puntos y se dobla hacia cada punto. */
export function smoothPath(points: readonly Point[]): string {
  const middle = (a: Point, b: Point) => `${round((a.x + b.x) / 2)} ${round((a.y + b.y) / 2)}`;
  const curves = points.map((point, i) => {
    const next = points[(i + 1) % points.length]!;
    return `Q${round(point.x)} ${round(point.y)} ${middle(point, next)}`;
  });
  return `M${middle(points.at(-1)!, points[0]!)}${curves.join("")}Z`;
}

/** Una mancha de borde irregular, siempre la misma para los mismos números: agua, nubes, manchas del pasto. */
export function blotch(x: number, y: number, width: number, height: number, seed: number): string {
  const corners = 9;
  return smoothPath(
    Array.from({ length: corners }, (_, i) => {
      const angle = (i / corners) * Math.PI * 2;
      const reach = 1 + 0.34 * Math.sin(seed * 3.7 + i * 2.1) + 0.14 * Math.sin(seed + i * 5.3);
      return { x: x + Math.cos(angle) * width * 0.5 * reach, y: y + Math.sin(angle) * height * 0.5 * reach };
    }),
  );
}
