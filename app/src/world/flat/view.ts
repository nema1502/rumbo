// La isla dibujada se mira de frente y desde arriba: lo que está en el piso se achata y lo que tiene altura sube. Acá se
// pasa de las medidas de la isla (places.ts) a las del papel, y nada más.
import { PLACES, placePoint } from "../places.ts";
import type { PlaceId } from "../types.ts";

export interface Point {
  x: number;
  y: number;
}

/** El papel. El 0, 0 es el centro de la isla, y arriba sobra lugar para la bandera. */
export const VIEW = { x: -222, y: -182, width: 444, height: 338 } as const;

/** Lo que mide en el papel una unidad de la isla. */
export const UNIT = 12;
/** Cuánto se achata el piso por mirarlo inclinado. */
export const TILT = 0.66;
/** Lo que sube en el papel una unidad de altura. */
const RISE = 10.5;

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

/** Un círculo acostado en el piso, para una elipse. */
export const lying = (radius: number): { rx: number; ry: number } => ({ rx: radius, ry: round(radius * TILT) });

/** Una caja del dibujo, en porcentajes: así vale para cualquier tamaño. */
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

function boxAround({ x, y }: Point, width: number, rise: number, below: number): Box {
  return {
    left: ((x - width / 2 - VIEW.x) / VIEW.width) * 100,
    top: ((y - rise - VIEW.y) / VIEW.height) * 100,
    width: (width / VIEW.width) * 100,
    height: ((rise + below) / VIEW.height) * 100,
  };
}

/** El mástil de la bandera, plantado en el medio del aro, y lo que mide la tela por dentro, contada desde la punta. */
export const FLAG = { base: bearing(HEADING, (RING.outer + RING.inner) / 2), mast: 66, logo: { x: 8, y: 10, width: 52, height: 30 } };

/** La caja donde va el logo propio, en la tela de la bandera. */
export function flagLogoBox(): Box {
  const { base, mast, logo } = FLAG;
  return {
    left: ((base.x + logo.x - VIEW.x) / VIEW.width) * 100,
    top: ((base.y - mast + logo.y - VIEW.y) / VIEW.height) * 100,
    width: (logo.width / VIEW.width) * 100,
    height: (logo.height / VIEW.height) * 100,
  };
}

/** La caja de un lugar: de la punta de lo que hay ahí hasta el piso. De arriba cuelga su cartel. */
export function placeBox(id: PlaceId): Box {
  return boxAround(placeOnPaper(id), 60, PLACES[id].height * RISE + 8, 10);
}

/** Dónde flota lo que todavía se puede sumar: entre la costa y el aro, en la dirección donde iría su lugar. */
export function buoyOnPaper(id: PlaceId): Point {
  const { angle, distance } = PLACES[id];
  // La fuente va en el centro, y ahí se la ofrece, como en el motor.
  if (distance === 0) return { x: 0, y: 0 };
  // Atrás van más cerca: si no, se encimarían con el aro.
  const isBehind = Math.abs(angle) > 90;
  const spot = bearing(180 - angle, isBehind ? 146 : 162);
  return { x: round(spot.x), y: round(spot.y) };
}

export function buoyBox(id: PlaceId): Box {
  return boxAround(buoyOnPaper(id), 44, 36, 10);
}

/** El giro que reparte puntos en un círculo sin que se encimen ni se note un orden: el de las semillas del girasol. */
export const SUNFLOWER = 137.508;

/** Un decimal alcanza para un dibujo y achica lo que viaja. */
export const round = (value: number): number => Math.round(value * 10) / 10;

/** Una curva cerrada y suave: pasa por el medio de cada par de puntos y se dobla hacia cada punto. */
export function smoothPath(points: readonly Point[]): string {
  const middle = (a: Point, b: Point) => `${round((a.x + b.x) / 2)} ${round((a.y + b.y) / 2)}`;
  const curves = points.map((point, i) => {
    const next = points[(i + 1) % points.length]!;
    return `Q${round(point.x)} ${round(point.y)} ${middle(point, next)}`;
  });
  // Con el índice y no con .at(-1), que un navegador de 2021 no tiene: este dibujo es lo que queda justo ahí, donde el motor no anda.
  return `M${middle(points[points.length - 1]!, points[0]!)}${curves.join("")}Z`;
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
