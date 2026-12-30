// Quiénes están en la isla. Pone a cada quien donde dicen los totales, le busca dónde quedarse y le da vida mientras
// espera. Un muñeco cualquiera no es nadie en particular: es una de las personas que entraron. Quien armó su personaje entra con él.
import { MAX_FIGURES, TABLE_IDS, type TableId, type WorldState } from "../../types.ts";
import { wayAcross } from "../crowd/paths.ts";
import { cheer, createPerson, finishRoute, hop, sendAlong, wave, type Person } from "../crowd/person.ts";
import { chosenLook, randomLook } from "../crowd/wardrobe.ts";
import { angleOf, distance, TAU, type Point } from "../kit/math.ts";
import { between, pick } from "../kit/random.ts";
import { ROUND_LIMIT, roundOf } from "./round.ts";
import type { DayStage } from "./stage.ts";

export { MAX_FIGURES };
/** Con más, se muestran estos adentro y el resto afuera: así, cuando alguien entra, siempre hay quien cruce el puente. */
const MAX_INSIDE = 270;

export function figuresFor(registered: number, entered: number): { inside: number; waiting: number } {
  const outside = Math.max(0, registered - entered);
  if (registered <= MAX_FIGURES) return { inside: entered, waiting: outside };
  const inside = Math.min(entered, MAX_INSIDE);
  return { inside, waiting: Math.min(outside, MAX_FIGURES - inside) };
}

/** Cuánto les dura lo que llevan en la mano, en segundos. */
const CARRYING = {
  food: { item: "plate", min: 16, max: 30 },
  coffee: { item: "cup", min: 12, max: 24 },
} as const;
/** Cuántas personas esperan el año adelante de todas: las primeras que llegaron. */
const IN_FRONT = 2;
/** Dónde espera quien llega con la ronda hecha: adentro, a un lado y otro de la puerta. La cámara le queda adelante, y nadie le tapa el número. */
const BY_THE_DOOR = { x: 1.9, z: 8.8, apart: 0.55, perSide: 3 };
/** Cuántas personas se ven comiendo al abrir la pantalla: las demás ya terminaron. */
const STILL_EATING = 14;

export class Cast {
  private readonly stage: DayStage;
  private nextEntry = 0;
  private firstEntry = 0;
  private characters: WorldState["characters"];
  /** La entrada de quien ganó el sorteo. */
  private champion: number | null = null;
  /** Está hecha la ronda de fin de año: nadie se va de ahí. */
  isGathered = false;
  /** Quienes llegaron después, y esperan al lado de la puerta. */
  private latecomers: Person[] = [];

  constructor(stage: DayStage) {
    this.stage = stage;
  }

  /** Vacía la isla y la vuelve a poblar. */
  reset(state: WorldState): void {
    this.stage.crowd.remove((person) => person.role !== "crew");
    this.bringUpTo(state);
    this.stage.rim.settle();
    if (this.isGathered) this.gather(true);
  }

  /** Suma a quienes faltan, ya en su lugar y sin caminar: al abrir la pantalla, al saltar de hora o con todo quieto. */
  bringUpTo(state: WorldState): void {
    const { crowd } = this.stage;
    const { inside, waiting } = figuresFor(state.registered, state.entered);
    for (let i = crowd.only("inside").length; i < inside; i++) this.addInside();
    this.nextEntry = state.entered;
    crowd.only("inside").forEach((person, i) => { person.entry = state.entered - inside + i; });
    this.updateCharacters(state);
    this.stage.rim.fill(state.ended ? 0 : waiting, true);
    for (const table of TABLE_IDS) this.markServed(table, state.handed[table] ?? 0);
  }

  /** Si se cambia u oculta un personaje, también cambia en quien ya cruzó o está cruzando. */
  updateCharacters(state: WorldState): void {
    this.characters = state.characters;
    this.firstEntry = state.entered - (state.characters?.length ?? 0);
    this.champion = state.champion === undefined ? null : this.firstEntry + state.champion;
    for (const person of this.stage.crowd.people) {
      if (person.role === "inside" || person.role === "arriving") this.dress(person);
    }
  }

  isChampion(person: Person): boolean {
    return this.champion !== null && person.entry === this.champion;
  }

  /** Se asigna al salir del aro, no al llegar: en el puente pueden adelantarse. */
  arriving(person: Person | undefined): void {
    const entry = this.nextEntry++;
    // En una tanda grande pueden agotarse los lugares del aro.
    if (!person && this.characters?.[entry - this.firstEntry]) {
      person = this.oldestFree(this.stage.crowd.only("inside"));
    }
    if (!person) return;
    person.entry = entry;
    this.dress(person);
  }

  private dress(person: Person): void {
    if (person.entry === undefined) return;
    const code = this.characters?.[person.entry - this.firstEntry] ?? undefined;
    if (code === person.look.character) return;
    const look = code ? chosenLook(person.look, code) : randomLook();
    if (!code && person.served.has("shirts")) look.top = this.stage.accent;
    this.stage.crowd.dress(person, { look });
  }

  private oldestFree(inside: Person[]): Person | undefined {
    return inside.filter(p => !p.busy).sort((a, b) => (a.entry ?? 0) - (b.entry ?? 0))[0];
  }

  /** Alguien que ya estaba adentro le deja su muñeco a quien acaba de entrar. Pasa solo en los eventos muy grandes. */
  makeRoom(state: WorldState): void {
    const inside = this.stage.crowd.only("inside");
    if (inside.length <= figuresFor(state.registered, state.entered).inside) return;
    const someone = this.characters ? this.oldestFree(inside) : pick(inside.filter((person) => !person.busy));
    if (someone) this.stage.crowd.dismiss(someone);
  }

  /** Le busca un lugar y la manda para allá. En la ronda de fin de año no: se queda donde está. */
  sendToRest(person: Person): void {
    if (this.isGathered) return;
    const spot = this.stage.spots.take(person);
    sendAlong(person, wayAcross(person, spot, person.lane), () => {
      person.hurry = 1;
      person.watching = this.somethingToWatch(person);
    });
  }

  /** Recién cruzó la puerta. Si ya está hecha la ronda, se corre a un costado: se suma en el próximo corte, cuando nadie lo ve. */
  comeIn(person: Person): void {
    if (!this.isGathered) return this.sendToRest(person);
    const { x, z, apart, perSide } = BY_THE_DOOR;
    const order = this.latecomers.push(person) - 1;
    const side = order % 2 ? -1 : 1;
    const row = Math.floor(order / 2) % perSide;
    sendAlong(person, [{ x: person.x, z }, { x: side * (x + row * apart), z }], () => {
      person.watching = { x: 0, z: 0 };
    });
  }

  /** Lo que se lleva de una mesa: el plato y el vaso por un rato, la polera puesta. */
  give(table: TableId, person: Person): void {
    const { crowd, timeline, accent } = this.stage;
    person.served.add(table);
    if (table === "shirts") {
      if (!person.look.character) crowd.dress(person, { look: { ...person.look, top: accent } });
      return;
    }
    const { item, min, max } = CARRYING[table];
    crowd.dress(person, { carrying: item });
    timeline.after(between(min, max), () => {
      if (person.carrying === item) crowd.dress(person, { carrying: null });
    });
  }

  /** Empezó otra comida: todos pueden volver a esa mesa. */
  newRound(table: TableId): void {
    for (const person of this.stage.crowd.people) person.served.delete(table);
  }

  /** Quien venía por el puente ya llegó: nadie lo está mirando. */
  finishArrivals(): void {
    for (const person of this.stage.crowd.only("arriving")) finishRoute(person);
  }

  /**
   * Falta un minuto para el año nuevo: cada quien deja lo que estaba haciendo y va a la plaza, y hacen una ronda alrededor de la brújula. Con
   * `atOnce` ya están ahí: es a oscuras, en un corte, o la pantalla recién se abre.
   */
  gather(atOnce: boolean): void {
    const { crowd, spots, still, viewer } = this.stage;
    this.isGathered = true;
    this.latecomers = [];
    const inside = crowd.only("inside");
    for (const person of inside) person.busy = false;
    const guests = inside.slice(0, ROUND_LIMIT);
    const byEntry = [...guests].sort((a, b) => (a.entry ?? 0) - (b.entry ?? 0));
    const early = byEntry.slice(0, IN_FRONT).sort((a, b) => a.x - b.x);
    const around = (person: Person): number => (angleOf(person) + TAU) % TAU;
    // Los demás van cada quien hacia su lado: así nadie cruza la plaza.
    const others = guests.filter((person) => !early.includes(person)).sort((a, b) => around(a) - around(b));
    const everyone = [...early, ...others];
    roundOf(everyone.length).forEach(({ x, z, beside, isExact }, i) => {
      const person = everyone[i]!;
      const nearest = spots.takeNear(person, { x, z });
      const spot = isExact ? { x, z } : nearest;
      person.mate = beside === null ? null : everyone[beside]!;
      // El plato y el vaso quedan en la mesa: hacen falta los dos brazos.
      if (person.carrying) crowd.dress(person, { carrying: null });
      const wait = (watching: Point): void => void Object.assign(person, { watching, hugging: true });
      if (!atOnce && !still) return sendAlong(person, wayAcross(person, spot, person.lane), () => wait({ x: 0, z: 0 }));
      // Con los pies en el piso y ya mirando para donde pasa todo: que nadie se dé vuelta delante de la cámara.
      const heading = Math.atan2(viewer.x - spot.x, viewer.z - spot.z);
      Object.assign(person, spot, { route: [], onArrive: null, speed: 0, lift: 0, liftSpeed: 0, heading });
      wait(viewer);
    });
  }

  /** Volvió la noche de siempre: la vida sigue, y termina de entrar quien esperaba en la puerta. */
  scatter(): void {
    if (!this.isGathered) return;
    this.isGathered = false;
    for (const person of this.latecomers.splice(0)) this.sendToRest(person);
  }

  /** Cambió el año: salta toda la gente que entró, y nadie más. En la foto de grupo se posa: los pies en el piso y los brazos arriba. */
  private rejoice(dt: number, joy: number): void {
    const { crowd, viewer, still, posing } = this.stage;
    for (const person of crowd.only("inside")) {
      person.watching = { x: viewer.x + person.lane * 30, z: viewer.z - person.lane * 30 };
      person.hugging = posing;
      if (still || posing) person.cheering = 1;
      else if (person.lift === 0 && Math.random() < dt * 5 * joy) cheer(person, between(3, 5));
    }
  }

  /** Quien no está haciendo nada mira, saluda o salta. Al terminar el día, festeja. */
  mingle(dt: number, celebrating: boolean): void {
    if (this.stage.joy > 0) return this.rejoice(dt, this.stage.joy);
    if (this.stage.still) return;
    if (this.stage.held) return this.hush();
    for (const person of this.stage.crowd.only("inside")) {
      if (person.route.length > 0) continue;
      if (Math.random() < dt * (celebrating ? 0.55 : 0.022)) {
        if (Math.random() < 0.45) wave(person);
        else hop(person, between(1.6, celebrating ? 3.6 : 2.4));
      }
      // En la ronda de fin de año no se distraen: se los tiene que ver de espaldas, abrazados, al cruzar la puerta.
      if (!person.busy && !person.hugging && Math.random() < dt * 0.05) person.watching = this.neighborOf(person);
    }
  }

  /** Se queda todo quieto. Quien tenía los brazos arriba los baja, cada quien a su tiempo. */
  private hush(): void {
    for (const person of this.stage.crowd.only("inside")) person.cheering = Math.min(person.cheering, 0.24 + 0.44 * person.lane);
  }

  private addInside(): void {
    const { crowd, spots } = this.stage;
    const person = createPerson("inside", randomLook(), { x: 0, z: 0, y: 0, heading: 0 });
    Object.assign(person, spots.take(person));
    person.hasPass = true;
    person.watching = this.somethingToWatch(person);
    person.heading = Math.atan2(person.watching.x - person.x, person.watching.z - person.z);
    crowd.add(person);
  }

  private markServed(table: TableId, count: number): void {
    const inside = this.stage.crowd.only("inside");
    let missing = Math.min(count, inside.length) - inside.filter((person) => person.served.has(table)).length;
    for (const person of inside) {
      if (missing <= 0) return;
      if (person.served.has(table)) continue;
      missing--;
      if (table === "shirts" || missing < STILL_EATING) this.give(table, person);
      else person.served.add(table);
    }
  }

  private somethingToWatch(person: Person): Point {
    const { stage } = this;
    if (stage.has("stage") && Math.random() < 0.45) return stage.pointAt("stage", { x: 0, z: 0 });
    return this.neighborOf(person);
  }

  /** Quien tiene más cerca. Sin nadie cerca, mira al centro. */
  private neighborOf(person: Person): Point {
    let nearest: Point = { x: 0, z: 0 };
    let best = 2.2;
    for (const other of this.stage.crowd.only("inside")) {
      const apart = distance(person, other);
      if (other === person || apart >= best) continue;
      best = apart;
      nearest = { x: other.x, z: other.z };
    }
    return nearest;
  }
}
