// La pose de una persona en un cuadro: cuánto se inclina, cómo lleva los brazos, qué pie va adelante. Son solo cuentas.
import { smoothstep } from "../kit/math.ts";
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
/** Las dos manos en la cabeza, para sacarse el casco. */
const TAKING_OFF = { swing: -2.6, spread: 0.12 };
/** Qué parte del tiempo pasa antes de sacárselo: recién del otro lado de la puerta, donde se ve. */
const FIRST_STEPS = 0.35;
/** Hasta qué parte del movimiento van las manos arriba. */
const HANDS_UP_UNTIL = 0.45;
/** Cuánto lleva de sacárselo, de 0 a 1. */
const takenOff = ({ gear }: Person): number => Math.max(0, (1 - gear - FIRST_STEPS) / (1 - FIRST_STEPS));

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
export function gearPoseOf(person: Person): GearPose {
  const off = takenOff(person);
  return {
    up: 0.5 * Math.sin(Math.min(1, off / 0.7) * Math.PI) - 0.42 * smoothstep(0.3, 0.7, off),
    forward: 0.42 * smoothstep(0.25, 0.65, off),
    size: 1 - smoothstep(0.74, 1, off),
  };
}

/** Los brazos se hamacan al andar, llevan lo que les dieron, y saludan. */
function armOf(person: Person, side: 1 | -1, walking: number, standing: number, time: number): Limb {
  const off = person.gear > 0 ? takenOff(person) : 0;
  if (off > 0 && off < HANDS_UP_UNTIL) return { swing: TAKING_OFF.swing, spread: side * TAKING_OFF.spread };
  // El plato va con las dos manos; el vaso, con la derecha.
  if (person.carrying === "plate" || (person.carrying === "cup" && side === 1)) return { swing: HOLDING, spread: side * -0.12 };
  if (person.waving > 0 && side === person.waveSide) return { swing: WAVING, spread: side * (0.35 + Math.sin(time * 13) * 0.3) };
  const beat = Math.sin(person.gait);
  if (person.look.wheelchair) return { swing: -0.5 + beat * 0.35 * walking, spread: side * 0.2 };
  return { swing: side * beat * 0.75 * walking + standing * Math.sin(person.gait * 0.6 + side) * 0.05, spread: side * 0.2 };
}

function footOf(person: Person, side: 1 | -1, walking: number): Step {
  if (person.look.wheelchair) return { forward: 0.32, up: 0.06 };
  return {
    forward: side * Math.cos(person.gait) * 0.13 * walking,
    up: Math.max(0, side * Math.sin(person.gait)) * 0.07 * walking,
  };
}
