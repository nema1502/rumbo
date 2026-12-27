// El cuaderno del día. Recibe totales cada tres segundos, mira cuánto subió cada número y lo reparte en hechos: si
// entraron cuatro, son cuatro hechos, y a cada uno le toca su persona. Sin un hecho, nadie camina.
//
// También decide cuándo sube el número que se muestra: cuando la persona llega, o a los seis segundos si se demoró. La
// pantalla nunca adelanta un número, y nunca lo atrasa más que eso. Acá no hay dibujo: se prueba solo (tests/mundo-dia).
import { TABLE_IDS, type TableId, type WorldState } from "../../types.ts";
import type { Random } from "../kit/random.ts";
import { LanternRelease } from "./lantern-release.ts";
import { momentsBetween, type Moment } from "./moments.ts";

/** Lo que hace una persona por vez. `counted` es que el auspicio pagó por ella. */
export type FactKind = "entered" | "counted" | "stamp" | TableId;
const FACT_KINDS: readonly FactKind[] = ["entered", "counted", ...TABLE_IDS, "stamp"];

export interface Fact {
  kind: FactKind;
  /** Cuándo sale alguien a hacerlo. */
  startsAt: number;
  /** Cuándo sube el número aunque no haya llegado. */
  deadline: number;
  started: boolean;
}

/** Cada cuánto llegan totales nuevos: lo que pasó en ese rato se reparte en ese mismo rato. */
export const SPREAD_SECONDS = 3;
/** Lo más que un número espera a su persona. */
export const PATIENCE_SECONDS = 6;
/** Si algo sube más que esto de una vez, no se muestra de a uno: se saltó a otra hora, o volvió la señal. */
export const LEAP = 60;

/** Cómo seguir después de recibir totales. */
export type Reading =
  /**
   * Paso a paso. En `moments`, lo que pasó una sola vez. En `rounds`, las mesas que empezaron de cero: terminó el
   * almuerzo y empezó el refrigerio.
   */
  | { follow: true; moments: Moment[]; rounds: TableId[] }
  /** No se puede: hay que empezar de nuevo desde estos totales. */
  | { follow: false };

type Tally = Record<FactKind, number>;

const tallyOf = (state: WorldState): Tally => ({
  entered: state.entered,
  counted: state.sponsor?.counted ?? 0,
  stamp: state.stamps,
  food: state.handed.food ?? 0,
  coffee: state.handed.coffee ?? 0,
  shirts: state.handed.shirts ?? 0,
});

/** Si la votación o el auspicio no contestaron esta vez, sigue valiendo lo último que se supo de ellos. */
const withLastKnown = (state: WorldState, last: WorldState): WorldState => ({
  ...state,
  sponsor: state.sponsor ?? last.sponsor,
  vote: state.vote ?? last.vote,
  raffle: state.raffle ?? last.raffle,
});

const isTable = (kind: FactKind): kind is TableId => TABLE_IDS.some((table) => table === kind);

export class Ledger {
  private current: WorldState;
  /** Los números que ya se ven. */
  private readonly seen: Tally;
  private facts: Fact[] = [];
  private readonly lanterns: LanternRelease;
  private readonly random: Random;

  /** Empieza con todo lo de `state` ya visto: quien entró antes de abrir la pantalla no vuelve a entrar. */
  constructor(state: WorldState, random: Random = Math.random) {
    this.current = state;
    this.seen = tallyOf(state);
    this.lanterns = new LanternRelease(state.vote, random);
    this.random = random;
  }

  /** Lo último que se supo, se haya visto o no. */
  get latest(): WorldState {
    return this.current;
  }

  receive(received: WorldState, now: number): Reading {
    const state = withLastKnown(received, this.current);
    const before = tallyOf(this.current);
    const after = tallyOf(state);
    const changes = FACT_KINDS.map((kind) => ({ kind, change: after[kind] - before[kind] }));
    const wentBack = changes.some(({ kind, change }) => change < 0 && !isTable(kind));
    if (wentBack || changes.some(({ change }) => change > LEAP) || !this.lanterns.canFollow(state.vote)) return { follow: false };

    const rounds: TableId[] = [];
    for (const { kind, change } of changes) {
      if (change < 0 && isTable(kind)) {
        rounds.push(kind);
        this.seen[kind] = after[kind];
        this.facts = this.facts.filter((fact) => fact.kind !== kind);
      } else {
        this.spread(kind, change, now);
      }
    }
    this.lanterns.receive(state.vote, now);
    const moments = momentsBetween(this.current, state);
    this.current = state;
    return { follow: true, moments, rounds };
  }

  /** Los hechos a los que les toca empezar. Cada uno sale una sola vez. */
  due(now: number): Fact[] {
    const due = this.facts.filter((fact) => !fact.started && fact.startsAt <= now).sort((a, b) => a.startsAt - b.startsAt);
    for (const fact of due) fact.started = true;
    return due;
  }

  /** Los que ya esperaron demasiado a su persona. */
  overdue(now: number): Fact[] {
    return this.facts.filter((fact) => fact.deadline <= now);
  }

  /** Se vio: el número sube. Devuelve el total, o null si ya se había contado. */
  show(fact: Fact): number | null {
    if (!this.facts.includes(fact)) return null;
    this.facts = this.facts.filter((other) => other !== fact);
    this.seen[fact.kind]++;
    return this.seen[fact.kind];
  }

  /** Da por visto todo lo que faltaba. Devuelve qué números cambiaron: es para cuando no hay caminata que esperar. */
  showAll(): FactKind[] {
    const kinds = FACT_KINDS.filter((kind) => this.facts.some((fact) => fact.kind === kind));
    for (const fact of this.facts) this.seen[fact.kind]++;
    this.facts = [];
    return kinds;
  }

  total(kind: FactKind): number {
    return this.seen[kind];
  }

  /** Cuántos faroles suben ahora. Sin hora, todos los que falten. */
  releaseLanterns(now = Infinity): number {
    return this.lanterns.release(now);
  }

  /** Cuánta gente falta que salga del aro a entrar. */
  get stillToEnter(): number {
    return this.facts.filter((fact) => fact.kind === "entered" && !fact.started).length;
  }

  /** Los totales, con los números que la isla ya mostró. */
  get shown(): WorldState {
    const { handed, sponsor, vote } = this.current;
    const shownHanded: WorldState["handed"] = {};
    for (const table of TABLE_IDS) if (handed[table] !== undefined) shownHanded[table] = this.seen[table];
    return {
      ...this.current,
      entered: this.seen.entered,
      stamps: this.seen.stamp,
      handed: shownHanded,
      sponsor: sponsor && this.shownSponsor(sponsor),
      vote: vote && { ...vote, voted: this.lanterns.raised },
    };
  }

  private spread(kind: FactKind, count: number, now: number): void {
    for (let i = 0; i < count; i++) {
      const startsAt = now + ((i + this.random()) / count) * SPREAD_SECONDS;
      this.facts.push({ kind, startsAt, deadline: startsAt + PATIENCE_SECONDS, started: false });
    }
  }

  private shownSponsor(sponsor: NonNullable<WorldState["sponsor"]>): WorldState["sponsor"] {
    const counted = this.seen.counted;
    // Con todo a la vista valen las cifras del servidor, tal cual. En el medio se cuenta por persona.
    if (counted === sponsor.counted) return sponsor;
    const paid = sponsor.perPerson * counted;
    return { ...sponsor, counted, paid, returned: sponsor.deposited - paid };
  }
}
