// El aro de la brújula, donde espera la gente. Mientras se arma hay un muñeco sin pintar por lugar; en vivo, uno por cada
// persona inscripta que todavía no entró. Siempre se ven parejos: si alguien se va, los demás se corren.
import { approach, polar, TAU, turnBetween } from "../kit/math.ts";
import { between } from "../kit/random.ts";
import type { Timeline } from "../kit/timeline.ts";
import { RIM_HEIGHT, RIM_RADIUS } from "../layout.ts";
import { CROWD_LIMIT, type Crowd } from "./crowd.ts";
import { createPerson, hop, wave, type Person, type RimSeat } from "./person.ts";
import { randomLook } from "./wardrobe.ts";

/** Cuántas entran en una fila. Con más, van en dos. */
const SINGLE_ROW = 118;
const FRONT_ROW = 19.32;
const BACK_ROW = 20.12;
/** El hueco que queda adelante, por donde sale el puente. */
const BRIDGE_GAP = 0.3;

/** El sitio número `index` de `total`, repartidos alrededor empezando por el puente. */
export function seatAt(index: number, total: number): RimSeat {
  const twoRows = total > SINGLE_ROW;
  const behind = twoRows && index % 2 === 1;
  const perRow = twoRows ? Math.ceil(total / 2) : total;
  const column = twoRows ? Math.floor(index / 2) : index;
  // Los de atrás van en los huecos de los de adelante, y nadie queda exactamente derecho.
  const share = (column + (behind ? 1 : 0.5)) / perRow - 0.5;
  const angle = Math.PI + share * (TAU - BRIDGE_GAP) + Math.sin(index * 12.9) * 0.012;
  const row = behind ? BACK_ROW : FRONT_ROW;
  return {
    angle,
    target: angle,
    radius: twoRows ? row : RIM_RADIUS + Math.sin(index * 7.3) * 0.18,
    tilt: Math.sin(index * 3.7) * 0.25,
  };
}

/** Cómo se espera afuera: con algo puesto que adentro no hace falta, y a cuánto del piso. */
interface Outside {
  geared: boolean;
  hover: number;
}

export class Rim {
  private readonly crowd: Crowd;
  private readonly timeline: Timeline;
  private readonly outside: Outside;

  constructor(crowd: Crowd, timeline: Timeline, outside: Outside = { geared: false, hover: 0 }) {
    this.crowd = crowd;
    this.timeline = timeline;
    this.outside = outside;
  }

  /** Deja exactamente a esa cantidad de gente esperando. Quien llega aparece al final, y los demás se corren. */
  fill(count: number, painted: boolean): void {
    const waiting = this.crowd.only("waiting");
    for (const person of waiting.slice(count)) this.crowd.dismiss(person);
    const missing = Math.min(count - waiting.length, CROWD_LIMIT - this.crowd.people.length);
    for (let i = 0; i < missing; i++) this.add(waiting.length + i, count, painted, i);
    this.closeGaps();
  }

  /** Cada quien va derecho a su sitio, sin correrse de a poco. */
  settle(): void {
    for (const { person, seat } of this.seated()) {
      seat.angle = seat.target;
      stand(person, seat);
    }
  }

  /** Quien está más cerca del puente: es quien entra. */
  next(): Person | undefined {
    const seated = this.seated();
    const toBridge = ({ seat }: Seated): number => Math.abs(turnBetween(0, seat.angle));
    return seated.sort((a, b) => toBridge(a) - toBridge(b))[0]?.person;
  }

  /** Se corren para tapar el hueco de quien se fue. */
  closeGaps(): void {
    const seated = this.seated().sort((a, b) => a.seat.angle - b.seat.angle);
    seated.forEach(({ seat }, i) => (seat.target = seatAt(i, seated.length).angle));
  }

  /** Abrió la inscripción: los muñecos se pintan en ola, empezando por la puerta. */
  paint(): void {
    for (const { person, seat } of this.seated()) {
      this.timeline.after(0.1 + Math.abs(turnBetween(0, seat.angle)) * 0.45, () => {
        this.crowd.dress(person, { painted: true });
        hop(person, between(2.6, 3.8));
      });
    }
  }

  /** La ola de la tribuna: arranca del lado donde pasó algo y da la vuelta. */
  cheer(from: number): void {
    for (const { person, seat } of this.seated()) {
      const away = Math.abs(turnBetween(from, seat.angle));
      this.timeline.after(away * 0.34 + between(0, 0.05), () => hop(person, between(3, 4)));
    }
  }

  step(dt: number, still: boolean): void {
    for (const { person, seat } of this.seated()) {
      if (seat.angle !== seat.target) {
        const left = seat.target - seat.angle;
        seat.angle = Math.abs(left) < 0.002 ? seat.target : seat.angle + left * approach(1.5, dt);
        stand(person, seat);
      }
      if (!still && person.painted && Math.random() < dt * 0.03) fidget(person);
    }
  }

  private seated(): Seated[] {
    return this.crowd.people.flatMap((person) => (person.role === "waiting" && person.seat ? [{ person, seat: person.seat }] : []));
  }

  /** `order` es en qué lugar de los que llegan juntos viene: aparecen uno atrás del otro. */
  private add(index: number, total: number, painted: boolean, order: number): void {
    const seat = seatAt(index, total);
    const person = createPerson("waiting", randomLook(), { x: 0, z: 0, y: RIM_HEIGHT, heading: 0 });
    person.seat = seat;
    person.painted = painted;
    person.gear = this.outside.geared ? 1 : 0;
    person.hover = this.outside.hover;
    stand(person, seat);
    person.size.jump(0);
    this.timeline.after(order * 0.006, () => {
      if (person.role === "waiting") person.size.target = 1;
    });
    this.crowd.add(person);
  }
}

interface Seated {
  person: Person;
  seat: RimSeat;
}

/** Esperar sin moverse nada no es de persona. */
function fidget(person: Person): void {
  if (Math.random() < 0.4) wave(person);
  else hop(person, between(1.6, 2.8));
}

function stand(person: Person, seat: RimSeat): void {
  Object.assign(person, polar(seat.angle, seat.radius));
  person.heading = seat.angle + Math.PI + seat.tilt;
}
