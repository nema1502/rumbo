// Cuándo suben los faroles de la votación. El voto es secreto, y la pantalla está a la vista de todos: si un farol subiera
// justo cuando alguien vota, se sabría de quién es. Por eso suben de a cinco, entre tres y siete segundos después, y sin
// que nadie vaya hasta el faro. El número sube con ellos.
import type { WorldVote } from "../../types.ts";
import { between, type Random } from "../kit/random.ts";

export const BATCH = 5;
export const DELAY_SECONDS = { min: 3, max: 7 };

/** Los que se pueden mostrar: mientras se vota, de a tandas enteras; al cerrar, todos. */
function showable(vote: WorldVote | null): number {
  if (!vote || vote.status === "ready") return 0;
  return vote.status === "closed" ? vote.voted : Math.floor(vote.voted / BATCH) * BATCH;
}

export class LanternRelease {
  /** Cuántos ya están arriba. */
  raised: number;
  /** Cuántos están arriba o esperando su momento. */
  private asked: number;
  private batches: { at: number; count: number }[] = [];
  private closed: boolean;
  private readonly random: Random;

  constructor(vote: WorldVote | null, random: Random) {
    this.raised = showable(vote);
    this.asked = this.raised;
    this.closed = vote?.status === "closed";
    this.random = random;
  }

  /** Si esta votación es la misma que venía. Cuando empieza otra, los votos vuelven a cero. */
  canFollow(vote: WorldVote | null): boolean {
    return showable(vote) >= this.asked && !(this.closed && vote?.status !== "closed");
  }

  receive(vote: WorldVote | null, now: number): void {
    const total = showable(vote);
    if (vote?.status === "closed" && !this.closed) {
      // Al cerrar ya no hay nada que cuidar: suben los que faltan y forman el resultado.
      this.closed = true;
      this.batches = [{ at: now, count: total - this.raised }];
    } else if (total > this.asked) {
      const at = now + between(DELAY_SECONDS.min, DELAY_SECONDS.max, this.random);
      this.batches.push({ at, count: total - this.asked });
    }
    this.asked = total;
  }

  /** Cuántos suben ahora. */
  release(now: number): number {
    const ready = this.batches.filter((batch) => batch.at <= now);
    if (ready.length === 0) return 0;
    this.batches = this.batches.filter((batch) => batch.at > now);
    const count = ready.reduce((sum, batch) => sum + batch.count, 0);
    this.raised += count;
    return count;
  }
}
