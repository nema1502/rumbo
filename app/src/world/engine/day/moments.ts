// Lo que pasa una sola vez en el día: se abre la votación, sale el resultado, se cierra la lista del sorteo. Salen de
// comparar los totales de antes con los de ahora.
import type { WorldNews, WorldState } from "../../types.ts";

export type Moment = Exclude<WorldNews, { total: number }>;

export function momentsBetween(before: WorldState, after: WorldState): Moment[] {
  return [...voteMoments(before, after), ...raffleMoments(before, after), ...endMoments(before, after)];
}

function voteMoments({ vote: before }: WorldState, { vote: after }: WorldState): Moment[] {
  if (!after || after.status === before?.status) return [];
  if (after.status === "open") return [{ kind: "voteOpened" }];
  return after.status === "closed" && before ? [{ kind: "voteClosed" }] : [];
}

function raffleMoments({ raffle: before }: WorldState, { raffle: after }: WorldState): Moment[] {
  const moments: Moment[] = [];
  if (after?.frozen && !before?.frozen) moments.push({ kind: "raffleLocked", eligible: after.eligible });
  if (after && after.winner !== null && after.winner !== before?.winner) moments.push({ kind: "raffleWinner", pass: after.winner });
  return moments;
}

function endMoments(before: WorldState, after: WorldState): Moment[] {
  const moments: Moment[] = [];
  if (after.sponsor?.closed && before.sponsor && !before.sponsor.closed) {
    moments.push({ kind: "sponsorClosed", returned: after.sponsor.returned });
  }
  if (after.ended && !before.ended) moments.push({ kind: "ended" });
  return moments;
}
