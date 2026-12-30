// El día del evento. No decide qué pasó: recibe totales, el cuaderno (ledger.ts) los parte en hechos, y cada hecho
// encuentra a una persona que lo haga (errands.ts). Acá se juntan los tres, y se cuenta lo que se va viendo.
import type { WorldNews, WorldState, WorldVote } from "../../types.ts";
import { hop, sendAlong, wave, type Person } from "../crowd/person.ts";
import { wayAcross } from "../crowd/paths.ts";
import { distance } from "../kit/math.ts";
import { between } from "../kit/random.ts";
import { Cast, figuresFor } from "./cast.ts";
import { Errands } from "./errands.ts";
import { Ledger, type Fact } from "./ledger.ts";
import type { Moment } from "./moments.ts";
import type { DayStage } from "./stage.ts";

export interface DayListener {
  onNews(news: WorldNews): void;
  /** Los totales que ya se ven, cada vez que cambia alguno. */
  onShown(shown: WorldState): void;
}

/** Cada cuántas entradas se festeja. */
const MILESTONE = 50;

export class Day {
  private readonly stage: DayStage;
  private readonly listener: DayListener;
  private readonly cast: Cast;
  private ledger: Ledger;
  private errands: Errands;
  private now = 0;

  constructor(stage: DayStage, state: WorldState, listener: DayListener) {
    this.stage = stage;
    this.listener = listener;
    this.cast = new Cast(stage);
    this.ledger = new Ledger(state);
    this.errands = this.newErrands();
    this.start(state);
  }

  /** Llegan totales nuevos. */
  receive(state: WorldState): void {
    const reading = this.ledger.receive(state, this.now);
    if (!reading.follow) return this.start(state);
    for (const table of reading.rounds) this.cast.newRound(table);
    this.cast.updateCharacters(state);
    this.fillRim();
    for (const moment of reading.moments) this.live(moment);
    if (this.stage.still) {
      this.catchUp();
      this.raise(this.ledger.releaseLanterns(), true);
    }
    this.report();
  }

  /** `elapsed` es el tiempo de verdad: los números no se atrasan aunque la máquina no llegue a dibujar. */
  step(dt: number, elapsed: number): void {
    this.now += elapsed;
    for (const fact of this.ledger.due(this.now)) {
      // En la ronda de fin de año nadie sale a buscar nada: el número sube solo.
      if (this.cast.isGathered && fact.kind !== "entered") this.show(fact);
      else this.errands.start(fact);
    }
    this.errands.step(dt);
    for (const fact of this.ledger.overdue(this.now)) this.show(fact);
    this.raise(this.ledger.releaseLanterns(this.now), false);
    this.cast.mingle(dt, this.ledger.latest.ended);
  }

  /** Se viene el año nuevo. Con `atOnce` la ronda ya está hecha, y con toda la gente que entró: también quien venía por el puente. */
  gather(atOnce: boolean): void {
    if (atOnce) {
      this.cast.finishArrivals();
      this.catchUp();
      this.report();
    }
    // Las filas se desarman. Lo que alguien había ido a buscar se cuenta igual, como cuando se demora.
    this.errands = this.newErrands();
    this.cast.gather(atOnce);
  }

  /** Volvió la noche de siempre. */
  scatter(): void {
    this.cast.scatter();
  }

  /** Pone todo como dicen los totales. Quien ya entró ya está en su lugar: no vuelve a entrar. */
  private start(state: WorldState): void {
    this.ledger = new Ledger(state);
    this.errands = this.newErrands();
    this.cast.reset(state);
    this.stage.clearLanterns();
    this.stage.raiseLanterns(this.ledger.shown.vote?.voted ?? 0, true);
    this.stage.openVote(state.vote?.status === "open");
    this.report();
  }

  private newErrands(): Errands {
    return new Errands(this.stage, this.cast, (fact) => this.show(fact));
  }

  /** No hay caminata que esperar, por el movimiento reducido o porque nadie está mirando: cada número sube y cada quien aparece en su lugar. */
  private catchUp(): void {
    for (const kind of this.ledger.showAll()) this.listener.onNews({ kind, total: this.ledger.total(kind) });
    this.cast.bringUpTo(this.ledger.latest);
    this.stage.rim.settle();
  }

  private show(fact: Fact): void {
    const total = this.ledger.show(fact);
    if (total === null) return;
    this.listener.onNews({ kind: fact.kind, total });
    if (fact.kind === "entered") {
      this.cast.makeRoom(this.ledger.latest);
      if (total % MILESTONE === 0) this.stage.milestone();
    }
    this.report();
  }

  private raise(count: number, atOnce: boolean): void {
    if (count === 0) return;
    this.stage.raiseLanterns(count, atOnce);
    this.listener.onNews({ kind: "voted", total: this.ledger.shown.vote?.voted ?? 0 });
    this.report();
  }

  /** En el aro queda un muñeco por cada persona que todavía no salió a entrar. */
  private fillRim(): void {
    const { registered, entered, ended } = this.ledger.latest;
    if (!ended) this.stage.rim.fill(figuresFor(registered, entered - this.ledger.stillToEnter).waiting, true);
  }

  private live(moment: Moment): void {
    this.listener.onNews(moment);
    if (moment.kind === "voteOpened") this.stage.openVote(true);
    if (moment.kind === "voteClosed") this.closeVote(this.ledger.latest.vote);
    // De la ronda de fin de año no se va nadie, ni a buscar un premio.
    if (moment.kind === "raffleLocked" && !this.cast.isGathered) this.lockRaffle();
    if (moment.kind === "raffleWinner" && !this.cast.isGathered) this.callWinner();
    if (moment.kind === "sponsorClosed") this.stage.returnCoins();
    if (moment.kind === "ended") for (const person of this.stage.crowd.only("waiting")) this.stage.crowd.dismiss(person);
  }

  private closeVote(vote: WorldVote | null): void {
    this.stage.openVote(false);
    this.raise(this.ledger.releaseLanterns(this.now), true);
    if (vote?.results && vote.voted > 0) this.stage.showResults(vote.results);
  }

  /** Quienes entraron saltan, de más cerca a más lejos: la lista son ellos. */
  private lockRaffle(): void {
    if (!this.stage.has("raffle")) return;
    this.stage.lockRaffle();
    const drum = this.stage.pointAt("raffle", { x: 0, z: 0 });
    for (const person of this.stage.crowd.only("inside")) {
      this.stage.timeline.after(distance(person, drum) * 0.09, () => hop(person, 3.2));
    }
  }

  /**
   * Quien ganó pasa al frente. Si su muñeco no está en la isla va otro, el que está más cerca de los que no son nadie en particular: nunca
   * el personaje que armó otra persona. Si todos armaron el suyo no pasa nadie, y queda el cartel, que dice la credencial.
   */
  private callWinner(): void {
    if (!this.stage.has("raffle")) return;
    const { crowd, timeline } = this.stage;
    const front = this.stage.pointAt("raffle", { x: 0, z: 1.9 });
    const free = crowd.only("inside").filter((person) => !person.busy);
    const anyone = free.filter((person) => !person.look.character).sort((a, b) => distance(a, front) - distance(b, front));
    const winner = free.find((person) => this.cast.isChampion(person)) ?? anyone[0];
    if (!winner) return;
    winner.busy = true;
    this.stage.spots.leave(winner);
    sendAlong(winner, wayAcross(winner, front, 0), () => {
      winner.watching = { x: 0, z: 0 };
      this.stage.celebrate(winner);
      this.applaud(winner);
      // Si en el medio empieza la cuenta de fin de año, el festejo se corta ahí: va a la ronda con los demás.
      const isUp = (): boolean => winner.busy;
      for (let i = 0; i < 6; i++) timeline.after(i * 0.45, () => isUp() && jumpForJoy(winner));
      timeline.after(9, () => {
        if (!isUp()) return;
        winner.busy = false;
        this.cast.sendToRest(winner);
      });
    });
  }

  private applaud(winner: Person): void {
    const { crowd, timeline } = this.stage;
    for (const person of crowd.only("inside")) {
      if (person !== winner && Math.random() < 0.7) timeline.after(between(0, 0.9), () => hop(person, between(2.5, 4)));
    }
  }

  private report(): void {
    const { shown } = this.ledger;
    if (shown.sponsor) {
      const { deposited, paid, closed } = shown.sponsor;
      const share = deposited > 0 ? paid / deposited : 0;
      this.stage.fillFountain(closed ? 0 : 1 - share, share);
    }
    this.listener.onShown(shown);
  }
}

function jumpForJoy(person: Person): void {
  hop(person, 6);
  wave(person);
}
