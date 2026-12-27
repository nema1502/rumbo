// Toda la gente de la isla. Le hace lugar a cada quien, la mueve, y se acuerda de cuándo hay que volver a pintarla.
import { distance, type Point } from "../kit/math.ts";
import { movePerson, wave, type Person, type Role } from "./person.ts";

/** Cuántas personas se dibujan como mucho, contando a quienes atienden. */
export const CROWD_LIMIT = 330;

/** A menos de esto, dos personas se pisan. */
const ELBOW_ROOM = 0.52;
/** La grilla para buscar vecinos: con casilleros de este tamaño, alcanza con mirar los nueve de alrededor. */
const CELL = 0.72;
/** Un número distinto por casillero, para una isla de 90 casilleros de lado. */
const cellKey = (column: number, row: number): number => (column + 64) * 256 + row + 64;

export class Crowd {
  people: Person[] = [];
  /** Hay que mandar los colores a la placa: vino o se fue alguien, o cambió lo que lleva puesto. */
  repaint = true;
  private readonly cells = new Map<number, Person[]>();

  get full(): boolean {
    return this.people.length >= CROWD_LIMIT;
  }

  add(person: Person): Person {
    this.people.push(person);
    this.repaint = true;
    return person;
  }

  remove(goes: (person: Person) => boolean): void {
    this.people = this.people.filter((person) => !goes(person));
    this.repaint = true;
  }

  /** Se achica hasta desaparecer. */
  dismiss(person: Person): void {
    person.role = "leaving";
    person.size.target = 0;
  }

  /** Le cambia lo que lleva puesto o en la mano. */
  dress(person: Person, changes: Partial<Pick<Person, "look" | "painted" | "hasPass" | "carrying">>): void {
    Object.assign(person, changes);
    this.repaint = true;
  }

  /** Quienes están haciendo eso ahora. */
  only(role: Role): Person[] {
    return this.people.filter((person) => person.role === role);
  }

  /** Quien atiende tampoco se queda duro: cada tanto asiente o saluda. */
  fidgetCrew(dt: number): void {
    for (const person of this.only("crew")) {
      if (Math.random() > dt * 0.06) continue;
      person.squash.push(-1.4);
      if (Math.random() < 0.4) wave(person);
    }
  }

  /** `groundAt` dice a qué altura está el piso donde está parada esa persona. */
  step(dt: number, groundAt: (person: Person) => number): void {
    this.makeRoom(dt);
    for (const person of this.people) {
      movePerson(person, dt);
      person.y = groundAt(person);
    }
    if (this.people.some(isGone)) this.remove(isGone);
  }

  /** Quienes se pisan se empujan apenas. Quien camina se abre paso más que quien espera. */
  private makeRoom(dt: number): void {
    this.cells.clear();
    const moving = this.people.filter((person) => person.role === "inside" || person.role === "arriving");
    for (const person of moving) {
      const key = cellKey(Math.floor(person.x / CELL), Math.floor(person.z / CELL));
      const cell = this.cells.get(key);
      if (cell) cell.push(person);
      else this.cells.set(key, [person]);
    }
    for (const person of moving) {
      const force = (person.route.length > 0 ? 2.4 : 1.1) * dt;
      this.eachNeighbor(person, (other) => pushAway(person, other, force));
    }
  }

  private eachNeighbor(person: Person, visit: (other: Person) => void): void {
    const column = Math.floor(person.x / CELL);
    const row = Math.floor(person.z / CELL);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const other of this.cells.get(cellKey(column + i, row + j)) ?? []) if (other !== person) visit(other);
      }
    }
  }
}

const isGone = (person: Person): boolean => person.role === "leaving" && person.size.value < 0.02;

function pushAway(person: Person, other: Point, force: number): void {
  const apart = distance(person, other);
  if (apart >= ELBOW_ROOM || apart < 0.003) return;
  const push = ((ELBOW_ROOM - apart) * force) / apart;
  person.x += (person.x - other.x) * push;
  person.z += (person.z - other.z) * push;
}
