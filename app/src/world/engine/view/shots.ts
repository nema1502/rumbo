// Las tomas de la cámara: qué se quiere ver en cada momento. Acá solo se dice; cómo se llega hasta ahí, en camera.ts.
import { PLACES, placePoint } from "../../places.ts";
import type { PlaceId } from "../../types.ts";
import { clamp, turnBetween } from "../kit/math.ts";
import { GROUND_HEIGHT } from "../layout.ts";
import { SITE_PLANS } from "../places/plan.ts";

export interface Shot {
  /** Cuánto de la isla tiene que entrar a lo ancho y a lo alto, en unidades de la isla. */
  width: number;
  height: number;
  /** Desde qué altura se mira, en radianes: 0 es al ras del agua. */
  tilt: number;
  /** Desde qué lado. Si falta, no cambia. */
  turn?: number;
  /** A qué punto se mira. */
  at: { x: number; y: number; z: number };
}

const CENTER = { x: 0, y: GROUND_HEIGHT, z: 0 };

/** Una toma de la isla entera, vista desde el frente. El alto sale del ancho: es un círculo mirado de costado. */
const wholeIsland = (width: number, tilt: number, turn?: number): Shot => ({
  width,
  height: width * Math.sin(tilt) * 0.98 + 2.5,
  tilt,
  turn,
  at: CENTER,
});

/** Cómo se ve el dibujo plano. El motor empieza desde acá, así uno se funde con el otro. */
export const FLAT_MAP_VIEW = { tilt: 0.78, turn: 0 };

/** `narrow` es un celular: ahí la isla llena el ancho y el aro se corta a los costados. */
export const buildShot = (narrow: boolean): Shot => wholeIsland(narrow ? 27.5 : 38.5, 0.72, -0.5);
export const liveShot = (narrow: boolean, tilt = 0.7, turn?: number): Shot => wholeIsland(narrow ? 27 : 33.5, tilt, turn);
export const LIVE_TURN = 0.42;

/** Abrió la inscripción: la puerta, el puente y la gente que espera. */
export const openingShot = (narrow: boolean): Shot => ({
  width: narrow ? 17 : 27,
  height: narrow ? 14 : 13,
  tilt: 0.36,
  turn: 0.42,
  at: { x: 0, y: 2, z: 10 },
});

/** El resultado de la votación: la isla de lejos, con las columnas de faroles atrás. */
export const resultsShot = (narrow: boolean): Shot => ({ ...wholeIsland(narrow ? 30 : 41, 0.5), at: { ...CENTER, y: 3 } });

/** Un lugar de cerca y de frente, con lo suyo alrededor. `from` es desde dónde se está mirando ahora. */
export function placeShot(id: PlaceId, from: number): Shot {
  const { height } = PLACES[id];
  const { x, z } = placePoint(id);
  const large = id === "stage" || id === "vote";
  return {
    width: large ? 14.5 : 13,
    height: height + 6.2,
    tilt: 0.5,
    turn: frontOf(id, from),
    at: { x: x * 0.92, y: GROUND_HEIGHT + height * 0.36, z: z * 0.92 },
  };
}

/** El mismo lugar, con más aire: se ve quién llega y quién se va. */
export const visitShot = (id: PlaceId, from: number, narrow: boolean): Shot => ({
  ...placeShot(id, from),
  width: narrow ? 15 : 21,
  height: narrow ? 11 : 12,
  tilt: 0.48,
});

/** Casi de frente, pero sin dar toda la vuelta: hasta 50 grados para el lado desde donde ya se miraba. */
function frontOf(id: PlaceId, from: number): number {
  if (id === "gate") return 0.45;
  if (id === "fountain") return -0.5;
  const { facing } = SITE_PLANS[id];
  return facing + clamp(turnBetween(facing, from), -0.85, 0.85);
}
