// Las tomas de la cámara: qué se quiere ver en cada momento. Acá solo se dice qué tiene que entrar; a qué distancia hay que
// ponerse lo calcula framing.ts, y cómo se llega hasta ahí, camera.ts.
import { HEADING } from "../../flat/view.ts";
import { PLACES, placePoint } from "../../places.ts";
import type { PlaceId } from "../../types.ts";
import { clamp, polar, radians, turnBetween, type Point3 } from "../kit/math.ts";
import { GROUND_HEIGHT, RIM_HEIGHT, RIM_RADIUS } from "../layout.ts";
import { SITE_PLANS } from "../places/plan.ts";
import type { Disc } from "./framing.ts";

export interface Shot {
  /** Lo que tiene que entrar. */
  discs: readonly Disc[];
  /** A qué punto se mira. */
  target: Point3;
  /** Desde qué altura se mira, en radianes: 0 es al ras del agua. */
  tilt: number;
  /** Desde qué lado. Si falta, no cambia. */
  turn?: number;
}

/** Cuánto espacio hay para la isla: la pantalla entera, el hueco entre los paneles, o un celular. */
export type Room = "open" | "framed" | "narrow";

const CENTER: Point3 = { x: 0, y: GROUND_HEIGHT, z: 0 };
/** Una persona parada en el aro. */
const RIM_HEAD = RIM_HEIGHT + 1.2;

/** La punta de la bandera, que es lo que más sube. */
const FLAG_TOP: Disc = { ...polar(radians(180 - HEADING), RIM_RADIUS), y: RIM_HEIGHT + 7, radius: 1.5 };

/** El aro entero, con la gente parada encima. */
const RIM: readonly Disc[] = [
  { ...CENTER, y: RIM_HEAD, radius: 20.4 },
  { ...CENTER, y: -0.5, radius: 21 },
];
/** En un celular el aro se corta a los costados: lo que importa es que la isla llene el ancho. */
const ISLAND_ONLY: Disc = { ...CENTER, radius: 13.4 };

/** La isla entera. Con paneles alrededor, el aro pasa por detrás de ellos, y `framed` dice qué tiene que verse. */
function wholeIsland(room: Room, framed: readonly Disc[], tilt: number, turn?: number): Shot {
  const discs = { open: [...RIM, FLAG_TOP], framed, narrow: [ISLAND_ONLY] };
  return { discs: discs[room], target: CENTER, tilt, turn };
}

/** Cómo se ve el dibujo plano. El motor empieza desde acá, así uno se funde con el otro. */
export const FLAT_MAP_VIEW = { tilt: 0.74, turn: 0 };

/** Al armar importan la bandera, que se está eligiendo, y la gente que espera. En vivo, lo que pasa en la isla. */
const BUILD_FRAMED: readonly Disc[] = [{ ...CENTER, y: RIM_HEAD, radius: 18 }, FLAG_TOP];
const LIVE_FRAMED: readonly Disc[] = [{ ...CENTER, y: RIM_HEAD, radius: 16.4 }];

export const buildShot = (room: Room): Shot => wholeIsland(room, BUILD_FRAMED, 0.72, -0.5);
export const liveShot = (room: Room, tilt = 0.7, turn?: number): Shot => wholeIsland(room, LIVE_FRAMED, tilt, turn);
export const LIVE_TURN = 0.42;

/** Abrió la inscripción: la puerta, el puente y la gente que espera de ese lado. */
export const openingShot = (room: Room): Shot => ({
  discs: [{ x: 0, y: GROUND_HEIGHT, z: 10, radius: room === "narrow" ? 7 : 11 }],
  target: { x: 0, y: 2, z: 10 },
  tilt: 0.36,
  turn: 0.42,
});

/** El resultado de la votación: la isla de lejos, con las columnas de faroles atrás. En un celular también entran las cinco. */
export const resultsShot = (room: Room): Shot => ({
  discs: [{ ...CENTER, radius: room === "narrow" ? 17 : 19 }, { x: 0, y: 14, z: 0, radius: 9 }],
  target: { ...CENTER, y: 3 },
  tilt: 0.5,
});

/** Un lugar de cerca y de frente, con lo suyo alrededor. `from` es desde dónde se está mirando ahora. */
export const placeShot = (id: PlaceId, from: number): Shot => aroundPlace(id, 5.9, 0.5, from);

/** El mismo lugar, con más aire: se ve quién llega y quién se va. */
export const visitShot = (id: PlaceId, from: number): Shot => aroundPlace(id, 8.5, 0.48, from);

function aroundPlace(id: PlaceId, radius: number, tilt: number, from: number): Shot {
  const { height } = PLACES[id];
  const { x, z } = placePoint(id);
  // Un poco hacia el centro: lo interesante de un lugar está del lado de la gente.
  const center = { x: x * 0.92, y: GROUND_HEIGHT, z: z * 0.92 };
  return {
    discs: [
      { ...center, radius },
      { ...center, y: GROUND_HEIGHT + height + 0.8, radius: 1.5 },
    ],
    target: center,
    tilt,
    turn: frontOf(id, from),
  };
}

/** Casi de frente, pero sin dar toda la vuelta: hasta 50 grados para el lado desde donde ya se miraba. */
function frontOf(id: PlaceId, from: number): number {
  if (id === "gate") return 0.45;
  if (id === "fountain") return -0.5;
  const { facing } = SITE_PLANS[id];
  return facing + clamp(turnBetween(facing, from), -0.85, 0.85);
}
