// La pose de una persona en un cuadro: cuánto se inclina, cómo lleva los brazos, qué pie va adelante. Son solo cuentas.
import { lerp, smoothstep } from "../kit/math.ts";
import type { Person } from "./person.ts";

/** Lo que mide una persona, en unidades de la isla. */
const FIGURE_SCALE = 1.16;

export interface Pose {
  scale: number;
  /** A qué altura van los pies del cuerpo, con saltos y rebotes. */
  height: number;
  heading: number;
  lean: number;
  roll: number;
  /** 1 es normal; menos, aplastada. */
  squash: number;
  /** Izquierdo y derecho: cuánto va hacia adelante y cuánto se abre. */
  arms: readonly [Limb, Limb];
  feet: readonly [Step, Step];
  /** A cuánto del piso está flotando. */
  hover: number;
}

/** Dónde va lo que se usa solo afuera, contado desde donde va puesto. */
export interface GearPose {
  up: number;
  forward: number;
  size: number;
}

interface Limb {
  swing: number;
  spread: number;
}

interface Step {
  forward: number;
  up: number;
}

const HOLDING = -1.12;
const WAVING = -2.75;
const CHEERING = -2.9;
/** El brazo por la espalda de alguien, por encima de su capa, y a cuánto llega. */
const HUGGING = { swing: -1.25, spread: 2.1, reach: 1 };
/** Las dos manos en la cabeza, para sacarse el casco. */
const TAKING_OFF = { swing: -2.6, spread: 0.12 };
/** Hasta qué parte del movimiento van las manos arriba. */
const HANDS_UP_UNTIL = 0.45;

/** Con `still` no hay paso ni respiración: queda parada. */
export function poseOf(person: Person, time: number, still: boolean): Pose {
  const seated = person.look.wheelchair;
  const walking = still ? 0 : person.motion;
  const standing = still ? 0 : 1 - person.motion;
  const beat = Math.sin(person.gait);
  const scale = Math.max(0.0001, person.size.value * person.look.height * FIGURE_SCALE);
  const bob = seated ? 0 : Math.abs(beat) * walking * (person.bouncy ? 0.2 : 0.075 * person.sway);
  const breath = standing * beat * 0.02;
  // Quien flota sube y baja despacio, y se ladea: no tiene dónde apoyarse.
  const adrift = Math.sin(person.gait * 0.55);
  const hover = person.hover * (1 + 0.4 * adrift);
  const tilt = 0.03 + person.hover * 0.28;
  return {
    scale,
    hover,
    height: person.y + person.lift + hover + (bob + (seated ? 0.12 : 0)) * scale,
    heading: person.heading,
    lean: 0.08 * walking,
    roll: seated ? 0 : beat * 0.12 * person.sway * walking + standing * Math.sin(person.gait * 0.5) * tilt,
    squash: 1 + person.squash.value + breath - (1 - Math.abs(beat)) * 0.04 * walking,
    arms: [armOf(person, -1, walking, standing, time), armOf(person, 1, walking, standing, time)],
    feet: [footOf(person, -1, walking), footOf(person, 1, walking)],
  };
}

/** Primero sube de la cabeza, después baja a las manos, y ahí se guarda. */
export function gearPoseOf({ gear }: Person): GearPose {
  const off = 1 - gear;
  return {
    up: 0.5 * Math.sin(Math.min(1, off / 0.7) * Math.PI) - 0.42 * smoothstep(0.3, 0.7, off),
    forward: 0.42 * smoothstep(0.25, 0.65, off),
    size: 1 - smoothstep(0.74, 1, off),
  };
}

/** Los brazos se hamacan al andar, llevan lo que les dieron, y saludan. */
function armOf(person: Person, side: 1 | -1, walking: number, standing: number, time: number): Limb {
  if (person.gear < 1 && person.gear > 1 - HANDS_UP_UNTIL) return { swing: TAKING_OFF.swing, spread: side * TAKING_OFF.spread };
  // El plato va con las dos manos; el vaso, con la derecha.
  if (person.carrying === "plate" || (person.carrying === "cup" && side === 1)) return { swing: HOLDING, spread: side * -0.12 };
  const hug = hugOf(person, side);
  if (person.raised < 0.002 && hug === 0) return loose(person, side, walking, standing, time);
  // De donde estaba va hacia arriba, o al hombro de quien tiene al lado: el abrazo gana.
  const up = { swing: CHEERING + Math.sin(time * 9 + person.lane * 20) * 0.16, spread: side * (0.4 + Math.sin(time * 11 + side) * 0.12) };
  const free = between(loose(person, side, walking, standing, time), up, person.raised);
  return between(free, { swing: HUGGING.swing, spread: side * HUGGING.spread }, hug);
}

const between = (from: Limb, to: Limb, share: number): Limb => ({ swing: lerp(from.swing, to.swing, share), spread: lerp(from.spread, to.spread, share) });

/** El brazo de quien no está festejando: se hamaca al andar, o saluda. */
function loose(person: Person, side: 1 | -1, walking: number, standing: number, time: number): Limb {
  if (person.waving > 0 && side === person.waveSide) return { swing: WAVING, spread: side * (0.35 + Math.sin(time * 13) * 0.3) };
  const beat = Math.sin(person.gait);
  if (person.look.wheelchair) return { swing: -0.5 + beat * 0.35 * walking, spread: side * 0.2 };
  return { swing: side * beat * 0.75 * walking + standing * Math.sin(person.gait * 0.6 + side) * 0.05, spread: side * 0.2 };
}

/** Cuánto le pasa ese brazo por los hombros a quien tiene al lado, de 0 a 1. Si una está adelante de la otra, nada. */
function hugOf({ mate, hugging, x, z, heading, look }: Person, side: 1 | -1): number {
  if (!hugging || !mate || look.wheelchair || mate.role !== "inside") return 0;
  const [dx, dz] = [mate.x - x, mate.z - z];
  const away = Math.hypot(dx, dz);
  if (away > HUGGING.reach) return 0;
  return smoothstep(0.55, 0.85, (side * (dx * Math.cos(heading) - dz * Math.sin(heading))) / away);
}

function footOf(person: Person, side: 1 | -1, walking: number): Step {
  if (person.look.wheelchair) return { forward: 0.32, up: 0.06 };
  return {
    forward: side * Math.cos(person.gait) * 0.13 * walking,
    up: Math.max(0, side * Math.sin(person.gait)) * 0.07 * walking,
  };
}
