// Quiénes están en la isla. Pone a cada quien donde dicen los totales, le busca dónde quedarse y le da vida mientras
// espera. Un muñeco cualquiera no es nadie en particular: es una de las personas que entraron. Quien armó su personaje entra con él.
import { MAX_FIGURES, TABLE_IDS, type TableId, type WorldState } from "../../types.ts";
import { wayAcross } from "../crowd/paths.ts";
import { cheer, createPerson, finishRoute, hop, sendAlong, wave, type Person } from "../crowd/person.ts";
import { chosenLook, randomLook } from "../crowd/wardrobe.ts";
import { angleOf, distance, polar, radians, TAU, type Point } from "../kit/math.ts";
import { between, pick } from "../kit/random.ts";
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
/**
 * La ronda alrededor de la brújula: a cuánto del centro va cada fila, cuánta gente entra en una, y desde qué ángulo se reparten. Ahí
 * está el poste de la guirnalda que queda adelante: así cae entre dos personas, y no tapa a ninguna.
 */
const ROUND = { rows: [4.15, 3.5, 2.8], perRow: 34, from: radians(22.5) };
/** Cuántas personas se ven comiendo al abrir la pantalla: las demás ya terminaron. */
const STILL_EATING = 14;

export class Cast {
  private readonly stage: DayStage;
  private nextEntry = 0;
  private firstEntry = 0;
  private characters: WorldState["characters"];
  /** La entrada de quien ganó el sorteo. */
  private champion: number | null = null;

  constructor(stage: DayStage) {
    this.stage = stage;
  }

  /** Vacía la isla y la vuelve a poblar. */
  reset(state: WorldState): void {
    this.stage.crowd.remove((person) => person.role !== "crew");
    this.bringUpTo(state);
    this.stage.rim.settle();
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

  /** Le busca un lugar y la manda para allá. */
  sendToRest(person: Person): void {
    const spot = this.stage.spots.take(person);
    sendAlong(person, wayAcross(person, spot, person.lane), () => {
      person.hurry = 1;
      person.watching = this.somethingToWatch(person);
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

  /**
   * Falta un minuto para el año nuevo: quien no está haciendo nada va a la plaza, y hacen una ronda alrededor de la brújula. Con
   * `atOnce` ya están ahí, también quien venía por el puente: es a oscuras, o la pantalla recién se abre.
   */
  gather(atOnce: boolean): void {
    const { crowd, spots, still } = this.stage;
    if (atOnce) for (const person of crowd.only("arriving")) finishRoute(person);
    const free = crowd.only("inside").filter((person) => !person.busy).slice(0, ROUND.rows.length * ROUND.perRow);
    const rows = Math.ceil(free.length / ROUND.perRow);
    const around = (person: Person): number => (angleOf(person) - ROUND.from + TAU) % TAU;
    // Cada quien va hacia su lado: así nadie cruza la plaza.
    free.sort((a, b) => around(a) - around(b)).forEach((person, i) => {
      const seat = polar(ROUND.from + ((i + 0.5) / free.length) * TAU, ROUND.rows[i % rows]!);
      const spot = spots.takeNear(person, seat);
      const lookAtTheNeedle = () => (person.watching = { x: 0, z: 0 });
      if (!atOnce && !still) return sendAlong(person, wayAcross(person, spot, person.lane), lookAtTheNeedle);
      Object.assign(person, spot, { route: [], onArrive: null });
      lookAtTheNeedle();
    });
  }

  /** Cambió el año: salta toda la gente que entró, y nadie más, de cara a quien mira. Con todo quieto se la ve con los brazos arriba. */
  private rejoice(dt: number, joy: number): void {
    const { crowd, viewer, still } = this.stage;
    for (const person of crowd.only("inside")) {
      person.watching = { x: viewer.x + person.lane * 30, z: viewer.z - person.lane * 30 };
      if (still) person.cheering = 1;
      else if (person.lift === 0 && Math.random() < dt * 5 * joy) cheer(person, between(3, 5));
    }
  }

  /** Quien no está haciendo nada mira, saluda o salta. Al terminar el día, festeja. */
  mingle(dt: number, celebrating: boolean): void {
    if (this.stage.joy > 0) return this.rejoice(dt, this.stage.joy);
    if (this.stage.still) return;
    for (const person of this.stage.crowd.only("inside")) {
      if (person.route.length > 0) continue;
      if (Math.random() < dt * (celebrating ? 0.55 : 0.022)) {
        if (Math.random() < 0.45) wave(person);
        else hop(person, between(1.6, celebrating ? 3.6 : 2.4));
      }
      if (!person.busy && Math.random() < dt * 0.05) person.watching = this.neighborOf(person);
    }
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
