// La fila de una mesa. Se atiende de a dos, cada quien avanza cuando se libera el lugar de adelante, y si la fila crece se
// atiende más rápido, como pasa de verdad.
import type { TableId } from "../../types.ts";
import { distance, type Point } from "../kit/math.ts";
import { between } from "../kit/random.ts";
import { sendAlong, type Person } from "../crowd/person.ts";

/** Dónde se para la fila, dicho desde la mesa: dos columnas y a cuánto del mostrador empieza. */
interface QueueShape {
  left: number;
  right: number;
  front: number;
  /** Lo que se tarda en atender a una persona. */
  seconds: number;
}

export const QUEUE_SHAPES: Record<TableId, QueueShape> = {
  food: { left: -0.75, right: 0.95, front: 1.05, seconds: 0.95 },
  coffee: { left: -0.34, right: 0.36, front: 1.9, seconds: 1 },
  shirts: { left: -0.65, right: 0.75, front: 1.5, seconds: 0.95 },
};

const SERVERS = 2;
const ROW_SPACING = 0.6;
/** Más larga que esto la fila no se dibuja: los de atrás esperan juntos. */
const LONGEST = 12;
/** Con esta cantidad en la fila empieza el apuro. */
const RELAXED = 3.5;

export class TableQueue {
  readonly line: Person[] = [];
  private readonly shape: QueueShape;
  /** Quienes todavía vienen caminando hacia la fila. */
  private readonly coming = new Set<Person>();
  /** A quiénes están atendiendo, y cuánto falta. */
  private readonly served = new Map<Person, number>();
  private readonly toIsland: (local: Point) => Point;

  constructor(shape: QueueShape, toIsland: (local: Point) => Point) {
    this.shape = shape;
    this.toIsland = toIsland;
  }

  /** El último lugar de la fila: hacia ahí va quien llega. */
  get tail(): Point {
    return this.placeInLine(this.line.length);
  }

  expect(person: Person): void {
    this.line.push(person);
    this.coming.add(person);
  }

  joined(person: Person): void {
    this.coming.delete(person);
  }

  /** Avanza la fila. Devuelve a quienes terminaron de atender. */
  step(dt: number): Person[] {
    this.line.forEach((person, i) => this.moveUp(person, i));
    this.callNext();
    const hurry = Math.max(1, this.line.length / RELAXED);
    const done: Person[] = [];
    for (const [person, left] of this.served) {
      if (left > dt * hurry) this.served.set(person, left - dt * hurry);
      else done.push(person);
    }
    for (const person of done) this.leave(person);
    return done;
  }

  private placeInLine(index: number): Point {
    const row = Math.floor(Math.min(index, LONGEST - 1) / SERVERS);
    const x = index % SERVERS ? this.shape.right : this.shape.left;
    return this.toIsland({ x, z: this.shape.front + row * ROW_SPACING });
  }

  private moveUp(person: Person, index: number): void {
    if (this.coming.has(person)) return;
    const place = this.placeInLine(index);
    if (distance(person, place) > 0.16) {
      if (person.route.length > 0) person.route = [place];
      else sendAlong(person, [place]);
    } else if (person.route.length === 0) {
      person.watching = this.toIsland({ x: 0, z: 0 });
    }
  }

  private callNext(): void {
    for (const person of this.line.slice(0, SERVERS)) {
      const ready = !this.coming.has(person) && person.route.length === 0;
      if (ready && !this.served.has(person)) this.served.set(person, this.shape.seconds * between(0.75, 1.2));
    }
  }

  private leave(person: Person): void {
    this.served.delete(person);
    this.line.splice(this.line.indexOf(person), 1);
  }
}
