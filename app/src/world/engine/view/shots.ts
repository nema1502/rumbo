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

/** Cuánto espacio hay para la isla: la pantalla entera, el hueco entre los paneles, un celular, o uno donde además sobra alto. */
export type Room = "open" | "framed" | "narrow" | "tall";
const isPhone = (room: Room): boolean => room === "narrow" || room === "tall";

const CENTER: Point3 = { x: 0, y: GROUND_HEIGHT, z: 0 };
/** Una persona parada en el aro. */
const RIM_HEAD = RIM_HEIGHT + 1.2;

/** La bandera, plantada en el aro: su punta, que es lo que más sube, y el medio de la tela. */
const FLAG_FOOT = polar(radians(180 - HEADING), RIM_RADIUS);
const FLAG_TOP: Disc = { ...FLAG_FOOT, y: RIM_HEIGHT + 7, radius: 1.5 };
const FLAG_CLOTH: Point3 = { x: FLAG_FOOT.x + 2.3, y: RIM_HEIGHT + 4.6, z: FLAG_FOOT.z };

/** El aro entero, con la gente parada encima. */
const RIM: readonly Disc[] = [
  { ...CENTER, y: RIM_HEAD, radius: 20.4 },
  { ...CENTER, y: -0.5, radius: 21 },
];
/** En un celular el aro se corta a los costados: lo que importa es que la isla llene el ancho. */
const ISLAND_ONLY: Disc = { ...CENTER, radius: 13.4 };

/** La isla entera. Con paneles alrededor, el aro pasa por detrás de ellos, y `framed` dice qué tiene que verse. */
function wholeIsland(room: Room, framed: readonly Disc[], tilt: number, turn?: number): Shot {
  // En un celular con alto de sobra entra también la bandera, sin achicar la isla.
  const discs = { open: [...RIM, FLAG_TOP], framed, narrow: [ISLAND_ONLY], tall: [ISLAND_ONLY, FLAG_TOP] };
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

/** La bandera de cerca: se está eligiendo qué va en ella. En una pantalla grande ya se la ve, y queda la isla entera. */
export const flagShot = (room: Room): Shot =>
  isPhone(room) ? { discs: [{ ...FLAG_CLOTH, radius: 4.4 }], target: FLAG_CLOTH, tilt: 0.3, turn: 0.24 } : buildShot(room);

/** Abrió la inscripción: la puerta, el puente y la gente que espera de ese lado. */
export const openingShot = (room: Room): Shot => ({
  discs: [{ x: 0, y: GROUND_HEIGHT, z: 10, radius: isPhone(room) ? 7 : 11 }],
  target: { x: 0, y: 2, z: 10 },
  tilt: 0.36,
  turn: 0.42,
});

/** El resultado de la votación: la isla de lejos, con las columnas de faroles atrás. En un celular también entran las cinco. */
export const resultsShot = (room: Room): Shot => ({
  discs: [{ ...CENTER, radius: isPhone(room) ? 17 : 19 }, { x: 0, y: 14, z: 0, radius: 9 }],
  target: { ...CENTER, y: 3 },
  tilt: 0.5,
});

/** La medianoche de fin de año: la isla abajo y el cielo arriba, que es donde pasa todo. */
export const midnightShot = (room: Room): Shot => ({
  discs: [{ ...CENTER, radius: isPhone(room) ? 13.4 : 18.5 }, { x: 0, y: 21, z: 0, radius: 1 }],
  target: { ...CENTER, y: 5 },
  tilt: 0.3,
  turn: LIVE_TURN,
});

/** Quienes llegaron juntos, saltando en la plaza. Con gente adentro la foto la saca el riel (rail.ts), y esto queda abajo. */
export const peopleShot = (room: Room): Shot => ({
  discs: [{ ...CENTER, radius: isPhone(room) ? 5.4 : 5.6 }, { ...CENTER, y: -2.6, radius: 1 }],
  target: { ...CENTER, y: 1 },
  tilt: 0.42,
  turn: LIVE_TURN,
});

/** Mientras cae la cascada, un paso atrás: se la tiene que ver caer. */
export const cascadeShot = (room: Room): Shot => {
  const { discs, ...shot } = midnightShot(room);
  return { ...shot, tilt: 0.24, discs: [...discs, { ...CENTER, y: -7, radius: isPhone(room) ? 13.4 : 20 }] };
};

/** La noche dorada: la isla entera, como en cualquier noche, y atrás el año prendido sobre el aro. */
export const goldenShot = (room: Room, tilt = 0.6, turn?: number): Shot => {
  const { discs, ...shot } = liveShot(room, tilt, turn);
  return { ...shot, discs: [...discs, { ...polar(LIVE_TURN + Math.PI, RIM_RADIUS), y: 8.6, radius: 0.5 }] };
};

/** Los últimos diez segundos: la plaza de cerca, con quienes entraron. */
export const countdownShot = (room: Room): Shot => ({
  discs: [{ ...CENTER, radius: isPhone(room) ? 6 : 8.5 }],
  target: CENTER,
  tilt: 0.5,
  turn: LIVE_TURN,
});

/** Un lugar de cerca y de frente, con lo suyo alrededor. `from` es desde dónde se está mirando ahora. */
export const placeShot = (id: PlaceId, from: number): Shot => aroundPlace(id, id === "food" ? 4.6 : 5.9, 0.5, from);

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
  // Del lado de afuera: del otro, la puerta queda adelante y la tapa.
  if (id === "food") return 1.15;
  const { facing } = SITE_PLANS[id];
  return facing + clamp(turnBetween(facing, from), -0.85, 0.85);
}
