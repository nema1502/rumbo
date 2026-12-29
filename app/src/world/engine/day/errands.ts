// A cada hecho, su persona. Quien entró cruza el puente, quien retiró su almuerzo hace la fila y vuelve con el plato,
// quien sumó un sello pasa por un stand. Cuando termina, avisa: recién ahí sube el número.
import { TABLE_IDS, type TableId } from "../../types.ts";
import { wayAcross, wayIn } from "../crowd/paths.ts";
import { sendAlong, type Person } from "../crowd/person.ts";
import { between, pick } from "../kit/random.ts";
import type { Cast } from "./cast.ts";
import type { Fact } from "./ledger.ts";
import { QUEUE_SHAPES, TableQueue } from "./queue.ts";
import type { DayStage } from "./stage.ts";

/** Cuánto se apura cada quien, comparado con su paso de siempre. */
const HURRY = { arriving: 1.95, entering: 1.15, toTable: 1.25 };

export class Errands {
  private readonly stage: DayStage;
  private readonly cast: Cast;
  private readonly onDone: (fact: Fact) => void;
  private readonly queues = new Map<TableId, TableQueue>();
  /** Qué fue a buscar cada persona de las filas. */
  private readonly wants = new Map<Person, Fact>();

  constructor(stage: DayStage, cast: Cast, onDone: (fact: Fact) => void) {
    this.stage = stage;
    this.cast = cast;
    this.onDone = onDone;
    for (const table of TABLE_IDS) {
      if (stage.has(table)) this.queues.set(table, new TableQueue(QUEUE_SHAPES[table], (local) => stage.pointAt(table, local)));
    }
  }

  /** Si no hay quien lo haga, o el lugar no está en la isla, el número sube igual. */
  start(fact: Fact): void {
    if (fact.kind === "entered") this.enter(fact);
    else if (fact.kind === "counted") this.pay(fact);
    else if (fact.kind === "stamp") this.visitBooth(fact);
    else this.lineUp(fact.kind, fact);
  }

  step(dt: number): void {
    for (const [table, queue] of this.queues) {
      for (const person of queue.step(dt)) this.finishAtTable(table, person);
    }
  }

  private enter(fact: Fact): void {
    const { crowd, rim } = this.stage;
    const person = rim.next();
    this.cast.arriving(person);
    if (!person) return this.onDone(fact);
    const from = person.seat?.angle ?? 0;
    person.role = "arriving";
    person.seat = null;
    person.hurry = HURRY.arriving;
    rim.closeGaps();
    sendAlong(person, wayIn(from, between(-0.55, 0.55)), () => {
      person.role = "inside";
      person.hurry = HURRY.entering;
      crowd.dress(person, { hasPass: true });
      this.stage.welcome(person);
      this.onDone(fact);
      this.cast.sendToRest(person);
    });
  }

  private pay(fact: Fact): void {
    if (!this.stage.has("fountain")) return this.onDone(fact);
    this.stage.tossCoin(() => this.onDone(fact));
  }

  private lineUp(table: TableId, fact: Fact): void {
    const queue = this.queues.get(table);
    const person = this.someoneFree((candidate) => !candidate.served.has(table));
    if (!queue || !person) return this.onDone(fact);
    this.takeAway(person);
    person.served.add(table);
    person.hurry = HURRY.toTable;
    this.wants.set(person, fact);
    const tail = queue.tail;
    queue.expect(person);
    sendAlong(person, wayAcross(person, tail, person.lane), () => queue.joined(person));
  }

  private finishAtTable(table: TableId, person: Person): void {
    const fact = this.wants.get(person);
    this.wants.delete(person);
    this.stage.serve(table, person);
    this.cast.give(table, person);
    if (fact) this.onDone(fact);
    this.letGo(person);
  }

  private visitBooth(fact: Fact): void {
    const { stage } = this;
    const person = this.someoneFree();
    if (!person || !stage.has("booths")) return this.onDone(fact);
    this.takeAway(person);
    const booth = stage.someBooth();
    const front = stage.pointAt("booths", { x: booth.x + Math.sin(booth.heading) + between(-0.32, 0.32), z: booth.z + 1 });
    sendAlong(person, wayAcross(person, front, person.lane), () => {
      person.watching = stage.pointAt("booths", booth);
      stage.stamp(person);
      this.onDone(fact);
      stage.timeline.after(1.3, () => this.letGo(person));
    });
  }

  /**
   * Alguien de adentro que no esté haciendo nada. Mejor si no es el personaje que armó alguien, que quizás no fue quien retiró, y mejor si
   * está parado.
   */
  private someoneFree(fits: (person: Person) => boolean = () => true): Person | undefined {
    const free = this.stage.crowd.only("inside").filter((person) => !person.busy && fits(person));
    const anyone = free.filter((person) => !person.look.character);
    const wanted = anyone.length > 0 ? anyone : free;
    const resting = wanted.filter((person) => person.route.length === 0);
    return pick(resting.length > 0 ? resting : wanted);
  }

  private takeAway(person: Person): void {
    person.busy = true;
    this.stage.spots.leave(person);
  }

  private letGo(person: Person): void {
    person.busy = false;
    if (person.role === "inside") this.cast.sendToRest(person);
  }
}
