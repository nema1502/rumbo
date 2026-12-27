// A qué distancia hay que ponerse para que algo entre entero en el hueco que dejan los paneles, y cuánto hay que correr la
// imagen para que quede centrado ahí. Son solo cuentas: sirven para cualquier pantalla y se prueban sin placa.
import { TAU, type Point3 } from "../kit/math.ts";

/** Un círculo acostado, a cierta altura. Con uno o varios se dice qué tiene que entrar en la imagen. */
export interface Disc extends Point3 {
  radius: number;
}

/** Desde dónde se mira: de qué lado, y desde qué altura. */
export interface Angle {
  turn: number;
  tilt: number;
}

/** Lo mismo, y qué forma tiene la pantalla: cuántas veces entra su alto en su ancho. */
export interface Viewpoint extends Angle {
  aspect: number;
}

/** Los ángulos de la cámara, y las distancias a las que puede ir. */
export const FIELD_OF_VIEW = 26;
/** Cuánto mundo entra a lo alto de la pantalla a una unidad de distancia. */
const SPREAD = 2 * Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
export const DISTANCE = { min: 16, max: 230 };

export interface Framing {
  distance: number;
  /** El centro de lo que se ve, contado desde el medio de la pantalla y en altos de pantalla. */
  centerX: number;
  centerY: number;
}

/** Un punto dicho desde la cámara: a la derecha, hacia arriba y hacia ella. */
interface Seen {
  right: number;
  up: number;
  toward: number;
}

const SAMPLES = 24;

function seenFrom({ turn, tilt }: Angle, target: Point3, { x, y, z }: Point3): Seen {
  const [dx, dy, dz] = [x - target.x, y - target.y, z - target.z];
  const nearer = dx * Math.sin(turn) + dz * Math.cos(turn);
  return {
    right: dx * Math.cos(turn) - dz * Math.sin(turn),
    up: dy * Math.cos(tilt) - nearer * Math.sin(tilt),
    toward: nearer * Math.cos(tilt) + dy * Math.sin(tilt),
  };
}

const rimOf = ({ x, y, z, radius }: Disc): Point3[] =>
  Array.from({ length: SAMPLES }, (_, i) => {
    const angle = (i / SAMPLES) * TAU;
    return { x: x + Math.sin(angle) * radius, y, z: z + Math.cos(angle) * radius };
  });

/** Los bordes de lo que se ve desde esa distancia, en altos de pantalla. */
function edgesFrom(distance: number, points: readonly Seen[]) {
  const across = points.map(({ right, toward }) => right / (distance - toward) / SPREAD);
  const upward = points.map(({ up, toward }) => up / (distance - toward) / SPREAD);
  return { left: Math.min(...across), right: Math.max(...across), bottom: Math.min(...upward), top: Math.max(...upward) };
}

/** `room` es el hueco libre, también en altos de pantalla: una pantalla entera de 1440 por 900 mide 1,6 por 1. */
export function frameDiscs(discs: readonly Disc[], target: Point3, angle: Angle, room: { width: number; height: number }): Framing {
  const points = discs.flatMap(rimOf).map((point) => seenFrom(angle, target, point));
  const nearest = Math.max(...points.map(({ toward }) => toward));
  // Cuanto más lejos, más chico: se busca por mitades la distancia justa.
  let near = Math.max(DISTANCE.min, nearest + 1);
  let far: number = DISTANCE.max;
  for (let i = 0; i < 24; i++) {
    const middle = (near + far) / 2;
    const edges = edgesFrom(middle, points);
    const fits = edges.right - edges.left <= room.width && edges.top - edges.bottom <= room.height;
    if (fits) far = middle;
    else near = middle;
  }
  const { left, right, bottom, top } = edgesFrom(far, points);
  return { distance: far, centerX: (left + right) / 2, centerY: (bottom + top) / 2 };
}
