// Una persona de la isla: dónde está, qué está haciendo y cómo se mueve su cuerpo. Acá no hay dibujo (figures.ts) ni
// decisiones sobre el evento (day/): solo lo que le pasa a un muñeco cuadro por cuadro.
import type { PlaceId, TableId } from "../../types.ts";
import { approach, distance, turnBetween, type Point, type Point3 } from "../kit/math.ts";
import { between, type Random } from "../kit/random.ts";
import { Spring } from "../kit/spring.ts";
import type { Look } from "./wardrobe.ts";

export type Role =
  /** Espera en el aro: está inscripta y todavía no llegó. */
  | "waiting"
  /** Viene por el puente. */
  | "arriving"
  /** Está adentro. */
  | "inside"
  /** Se achica y desaparece. */
  | "leaving"
  /** Atiende en un lugar: no se mueve de ahí. */
  | "crew";

/** Su sitio en el aro. */
export interface RimSeat {
  angle: number;
  /** A dónde se corre cuando otra persona se va y deja un hueco. */
  target: number;
  radius: number;
  /** Nadie mira exactamente al centro. */
  tilt: number;
}

export interface Person extends Point3 {
  role: Role;
  look: Look;
  /** Posición de la entrada, no el número de la credencial. */
  entry?: number;
  /** Sin pintar es un lugar libre; pintada es alguien que se inscribió. */
  painted: boolean;
  /** Lleva la credencial colgada: ya entró. */
  hasPass: boolean;
  /** Lo que se usa solo afuera (en el espacio, el casco): 1 es puesto, 0 es que no lo tiene, y en el medio se lo saca. */
  gear: number;
  /** A cuánto del piso flota. Al salir para la puerta apoya los pies. */
  hover: number;
  carrying: "plate" | "cup" | null;
  /** Lo que ya retiró: no vuelve a la misma mesa. */
  served: Set<TableId>;
  /** Está yendo a hacer algo, o haciéndolo. */
  busy: boolean;
  seat: RimSeat | null;
  /** Dónde atiende, y la altura de lo que pisa si no es el suelo (el escenario). */
  worksAt: PlaceId | null;
  standsOn: number | null;

  heading: number;
  /** Lo que mira cuando está quieta. */
  watching: Point | null;
  route: Point[];
  onArrive: (() => void) | null;
  speed: number;
  readonly topSpeed: number;
  hurry: number;
  /** Por qué carril de la ronda va, de -0,45 a 0,45: así dos que se cruzan no se atraviesan. */
  readonly lane: number;

  /** Aparece y se va creciendo y achicándose. */
  readonly size: Spring;
  readonly squash: Spring;
  /** Cuánto despegó del piso, y a qué velocidad. */
  lift: number;
  liftSpeed: number;
  /** El compás del paso, en radianes, y qué tan rápido lo marca. */
  gait: number;
  readonly pace: number;
  /** De 0, quieta, a 1, caminando. */
  motion: number;
  /** Cuánto se hamaca al andar. Algunas van a los saltitos. */
  readonly sway: number;
  readonly bouncy: boolean;
  /** Cuánto le queda del saludo, y con qué mano. */
  waving: number;
  /** Cuánto le queda de tener los dos brazos arriba, y cuánto los tiene arriba ahora, de 0 a 1: ni suben ni bajan de golpe. */
  cheering: number;
  raised: number;
  /** A quién tiene al lado en la ronda de fin de año, y si le pasa el brazo por los hombros. */
  mate: Person | null;
  hugging: boolean;
  readonly waveSide: 1 | -1;
}

const HOP_GRAVITY = 17;
/** Lo que tarda en sacarse lo de afuera, en segundos. */
const GEAR_SECONDS = 1.5;
/** Qué tan rápido suben y bajan los brazos. */
const ARMS_PACE = 15;
/** A esta distancia del centro termina el puente: ahí se lo empieza a sacar, delante de la puerta, donde se ve. */
const LANDFALL = 12.4;
/** A menos de esto de un punto del camino, pasa al siguiente. En el último llega más justo. */
const CORNER = 0.45;
const ARRIVED = 0.09;
/** La velocidad a la que el paso se ve natural. */
const WALKING_SPEED = 1.8;

/** Dónde aparece, y hacia dónde mira. */
interface Entrance extends Point3 {
  heading: number;
}

export function createPerson(role: Role, look: Look, at: Entrance, random: Random = Math.random): Person {
  return {
    ...at,
    role,
    look,
    painted: true,
    hasPass: false,
    gear: 0,
    hover: 0,
    carrying: null,
    served: new Set(),
    busy: false,
    seat: null,
    worksAt: null,
    standsOn: null,
    watching: null,
    route: [],
    onArrive: null,
    speed: 0,
    topSpeed: between(1.7, 2.5, random),
    hurry: 1,
    lane: between(-0.45, 0.45, random),
    size: new Spring(1, 160, 13),
    squash: new Spring(0, 190, 12),
    lift: 0,
    liftSpeed: 0,
    gait: between(0, 9, random),
    pace: between(0.75, 1.3, random),
    motion: 0,
    sway: between(0.7, 1.35, random),
    bouncy: random() < 0.16,
    waving: 0,
    cheering: 0,
    raised: 0,
    mate: null,
    hugging: false,
    waveSide: random() < 0.5 ? 1 : -1,
  };
}

/** Un salto con ganas. Quien está en silla se sacude en el asiento. */
export function hop(person: Person, force: number): void {
  if (person.look.wheelchair) {
    person.squash.push(3);
    return;
  }
  if (person.lift > 0) return;
  person.liftSpeed = force;
  person.squash.push(2);
}

export function wave(person: Person): void {
  person.waving = 1;
}

/** Salta con los brazos arriba. */
export function cheer(person: Person, force: number): void {
  hop(person, force);
  person.cheering = 1;
}

/** La manda por un camino. Al llegar corre `onArrive`, si no la mandaron antes a otro lado. */
export function sendAlong(person: Person, route: Point[], onArrive: (() => void) | null = null): void {
  person.route = route;
  person.onArrive = onArrive;
  person.watching = null;
}

/** Termina su camino en el acto: es para cuando nadie está mirando. */
export function finishRoute(person: Person): void {
  Object.assign(person, { route: [], gear: 0, hover: 0 });
  arrive(person);
}

export function movePerson(person: Person, dt: number): void {
  person.size.step(dt);
  if (person.route.length > 0) walk(person, dt);
  else rest(person, dt);
  person.motion = Math.min(1, person.speed / WALKING_SPEED);
  person.gait += dt * person.pace * (person.motion > 0.05 ? 8.2 * (0.6 + person.motion * 0.45) : 1.9);
  person.waving = Math.max(0, person.waving - dt * 0.55);
  person.raised += (Number(person.cheering > 0) - person.raised) * approach(ARMS_PACE, dt);
  person.cheering = Math.max(0, person.cheering - dt * 0.7);
  if (person.gear > 0 && hasLanded(person)) person.gear = Math.max(0, person.gear - dt / GEAR_SECONDS);
  if (person.role !== "waiting") person.hover -= person.hover * approach(5, dt);
  bounce(person, dt);
}

const hasLanded = ({ role, x, z }: Person): boolean =>
  role === "inside" || (role === "arriving" && Math.hypot(x, z) < LANDFALL);

function walk(person: Person, dt: number): void {
  const next = person.route[0]!;
  const last = person.route.length === 1;
  const left = distance(person, next);
  if (left < (last ? ARRIVED : CORNER)) {
    person.route.shift();
    if (last) arrive(person);
    return;
  }
  // Al llegar frena.
  const wanted = person.topSpeed * person.hurry * (last ? Math.min(1, 0.35 + left) : 1);
  person.speed += (wanted - person.speed) * approach(7, dt);
  person.heading += turnBetween(person.heading, Math.atan2(next.x - person.x, next.z - person.z)) * approach(9, dt);
  const step = Math.min(left, person.speed * dt);
  person.x += ((next.x - person.x) / left) * step;
  person.z += ((next.z - person.z) / left) * step;
}

function arrive(person: Person): void {
  const { onArrive } = person;
  person.onArrive = null;
  onArrive?.();
}

function rest(person: Person, dt: number): void {
  person.speed -= person.speed * approach(9, dt);
  if (!person.watching) return;
  const { x, z } = person.watching;
  person.heading += turnBetween(person.heading, Math.atan2(x - person.x, z - person.z)) * approach(6, dt);
}

function bounce(person: Person, dt: number): void {
  if (person.lift > 0 || person.liftSpeed > 0) {
    person.liftSpeed -= HOP_GRAVITY * dt;
    person.lift += person.liftSpeed * dt;
    if (person.lift <= 0) {
      // Al caer se aplasta según con cuánta fuerza llegó.
      person.squash.push(-Math.min(6, Math.abs(person.liftSpeed)) * 0.9);
      person.lift = 0;
      person.liftSpeed = 0;
    }
  }
  person.squash.step(dt);
}
