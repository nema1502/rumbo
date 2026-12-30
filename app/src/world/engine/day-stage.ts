// Cómo se ve en la isla cada cosa que pasa en el día. El día (day/) dice "a esta persona la atendieron en la comida"; acá
// la mesa se sacude, sale la burbuja con el plato y, si es una polera, la persona salta.
import type { PlaceId, TableId, WorldVote } from "../types.ts";
import type { Crowd } from "./crowd/crowd.ts";
import { hop, type Person } from "./crowd/person.ts";
import type { Rim } from "./crowd/rim.ts";
import { Spots } from "./crowd/spots.ts";
import { planColumns, type ColumnPlan } from "./day/columns.ts";
import type { DayStage } from "./day/stage.ts";
import type { BubbleLook } from "./effects/bubbles.ts";
import type { Island } from "./island.ts";
import { angleOf, polar, type Point, type Point3 } from "./kit/math.ts";
import { CONFETTI, INK, MINT, WHITE, YELLOW } from "./kit/palette.ts";
import { between } from "./kit/random.ts";
import type { Timeline } from "./kit/timeline.ts";
import { GROUND_HEIGHT } from "./layout.ts";
import { COIN_SOURCE, COIN_TARGET } from "./places/fountain.ts";

/** El naranja que se lee sobre blanco (--acento-texto). */
const ORANGE_INK = "#AC390B";
const WELCOME: BubbleLook = { icon: "check", background: MINT, ink: INK, seconds: 0.9 };
const STAMP: BubbleLook = { icon: "check", background: YELLOW, ink: INK, seconds: 1 };
const WINNER: BubbleLook = { icon: "raffle", background: YELLOW, ink: INK, seconds: 5 };
const served = (table: TableId): BubbleLook => ({ icon: table, background: WHITE, ink: ORANGE_INK, seconds: 1.1 });

/** Cuántas monedas vuelven al barco. Representan lo que sobró: el monto lo dice el cartel. */
const COINS_BACK = 14;
/** A menos de esto de la orilla, alguien se mojaría los pies. */
const SAFE_SHORE = 0.95;
/** Cuánto se queda el resultado a la vista, en segundos. */
const RESULTS_SECONDS = 17;
/** A cuánto del centro se abren los fuegos, para las personas de la isla: tan lejos que todas miran para el mismo lado. */
const FAR_AWAY = 60;
/** Los papelitos del festejo: tres tandas sobre la plaza. */
const PARTY = { bursts: 3, every: 0.7, papers: 90 };

export interface StageListener {
  /** Hay un resultado a la vista, o dejó de estarlo. */
  onResults(plan: ColumnPlan | null): void;
  /** Desde qué lado se mira. */
  viewTurn(): number;
}

export class IslandStage implements DayStage {
  readonly crowd: Crowd;
  readonly rim: Rim;
  readonly timeline: Timeline;
  readonly spots = new Spots();
  private readonly island: Island;
  private readonly listener: StageListener;

  constructor(island: Island, listener: StageListener) {
    this.island = island;
    this.listener = listener;
    this.crowd = island.crowd;
    this.rim = island.rim;
    this.timeline = island.timeline;
  }

  get still(): boolean {
    return this.island.still;
  }

  get accent(): string {
    return this.island.accent;
  }

  get joy(): number {
    return this.island.joy;
  }

  get posing(): boolean {
    return this.island.posing;
  }

  get held(): boolean {
    return this.island.held;
  }

  /** El lado del cielo: a las doce la gente mira los fuegos, y nosotros la vemos de espaldas, como quien está atrás en la plaza. */
  get viewer(): Point {
    return polar(this.listener.viewTurn() + Math.PI, FAR_AWAY);
  }

  /** Busca dónde se puede parar la gente. Hay que volver a mirar cada vez que cambian los lugares. */
  survey(): void {
    const { terrain, sites } = this.island;
    terrain.upload();
    const isDry = ({ x, z }: Point): boolean => terrain.field.shoreAt(x, z) > SAFE_SHORE;
    this.spots.survey((point) => isDry(point) && !sites.some((site) => site.blocks(point)));
  }

  has(place: PlaceId): boolean {
    return this.island.site(place).placed;
  }

  pointAt(place: PlaceId, local: Point): Point {
    return this.island.site(place).toIsland(local);
  }

  someBooth(): Point & { heading: number } {
    const { booths } = this.island.places;
    return booths.spot(Math.floor(Math.random() * booths.count));
  }

  welcome(person: Person): void {
    this.island.places.gate.welcomeOne();
    this.island.bubbles.show(person, WELCOME);
  }

  serve(table: TableId, person: Person): void {
    this.island.site(table).nudge(0.5);
    this.island.bubbles.show(person, served(table));
    if (table === "shirts") hop(person, 3.6);
  }

  stamp(person: Person): void {
    this.island.bubbles.show(person, STAMP);
  }

  tossCoin(onLanded: () => void): void {
    const { fountain } = this.island.places;
    fountain.toss();
    this.island.coins.toss({
      from: fromFountain(COIN_SOURCE),
      to: fromFountain(COIN_TARGET),
      seconds: 0.95,
      arc: 1.5,
      onLanded: () => {
        fountain.catch();
        onLanded();
      },
    });
  }

  fillFountain(left: number, paid: number): void {
    this.island.places.fountain.level(left, paid);
  }

  returnCoins(): void {
    if (this.still) return;
    for (let i = 0; i < COINS_BACK; i++) {
      this.timeline.after(0.3 + i * 0.2, () => {
        this.island.coins.toss({ from: fromFountain(COIN_SOURCE), to: this.island.vessel.hold, seconds: 1.5, arc: 4.5 });
      });
    }
  }

  openVote(open: boolean): void {
    this.island.places.vote.vote(open);
    if (open) this.island.site("vote").nudge(3);
  }

  raiseLanterns(count: number, atOnce: boolean): void {
    const votePlace = this.island.site("vote");
    // Se puede votar sin haber puesto ese lugar: entonces no hay de dónde salir, y aparecen arriba.
    const appear = atOnce || !votePlace.placed;
    this.island.lanterns.raise(count, { ...votePlace.point, y: GROUND_HEIGHT + this.island.places.vote.mouth }, appear);
    if (!appear) votePlace.nudge(1);
  }

  clearLanterns(): void {
    this.island.lanterns.clear();
    this.listener.onResults(null);
  }

  showResults(results: NonNullable<WorldVote["results"]>): void {
    const { lanterns } = this.island;
    const plan = planColumns(results, lanterns.count);
    lanterns.arrange(plan, this.listener.viewTurn());
    this.listener.onResults(plan);
    this.timeline.after(RESULTS_SECONDS, () => {
      lanterns.arrange(null, 0);
      this.listener.onResults(null);
    });
  }

  lockRaffle(): void {
    this.island.site("raffle").nudge(3);
    this.island.places.raffle.poke();
  }

  celebrate(person: Person): void {
    const head = { x: person.x, y: 1.6, z: person.z };
    this.island.bubbles.show(person, WINNER);
    this.island.sparks.burst(head, { colors: CONFETTI, count: 80, force: 6.5, paper: true, lasting: 3, gravity: 7 });
  }

  milestone(): void {
    this.island.visitor.appear(angleOf(this.island.vessel.hold));
  }

  /** Terminó el día, o se terminó de contarlo. */
  party(): void {
    if (this.still) return;
    for (let i = 0; i < PARTY.bursts; i++) {
      this.timeline.after(i * PARTY.every, () => {
        this.island.sparks.burst({ x: 0, y: 6, z: 0 }, { colors: CONFETTI, count: PARTY.papers, force: 6.5, spread: 1.5, paper: true, lasting: 4, gravity: 7 });
      });
    }
    for (const person of this.crowd.only("inside")) {
      for (let i = 0; i < PARTY.bursts; i++) this.timeline.after(i * PARTY.every + between(0, 0.6), () => hop(person, between(3, 4.6)));
    }
  }
}

/** Lo de la fuente está dicho desde su piso; las monedas vuelan por toda la isla. */
const fromFountain = ({ x, y, z }: Point3): Point3 => ({ x, y: y + GROUND_HEIGHT, z });
