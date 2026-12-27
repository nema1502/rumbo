// Lo que las otras tarjetas de la credencial (los stands, el equipo, las votaciones) saben, dicho como lo entiende el camino.
import type { PassTeamState } from "../../../server/evento/equipo.ts";
import type { PassRoute } from "../../../server/stands.ts";
import type { PassPathData, VoteNow } from "./stops.ts";

export function boothsOf({ visited, target, total }: Pick<PassRoute, "visited" | "target" | "total">): PassPathData["booths"] {
  // Sin una meta, la ruta se completa con todos.
  return { visited, goal: target ?? total };
}

export function teamOf({ allowed, team }: PassTeamState): PassPathData["team"] {
  return allowed ? { name: team?.name ?? null } : null;
}

/** Lo que solo sabe este navegador: en cuáles votó, y en cuáles ya no hay nada que hacer desde acá. */
interface KnownHere {
  hasVoted(ballotId: string): boolean;
  isSettled(ballotId: string): boolean;
}

/** Cómo va la votación, entre todas las del evento. Undefined si todavía no hay ninguna. */
export function voteOf(ballots: readonly { id: string; status: "open" | "closed" }[], { hasVoted, isSettled }: KnownHere): VoteNow | undefined {
  const open = ballots.filter(({ status }) => status === "open");
  const pending = open.find(({ id }) => !hasVoted(id) && !isSettled(id));
  if (pending) return { progress: "open", ballotId: pending.id };
  if (open.some(({ id }) => !hasVoted(id))) return { progress: "elsewhere" };
  if (ballots.some(({ id }) => hasVoted(id))) return { progress: "voted" };
  return ballots.length > 0 ? { progress: "closed" } : undefined;
}
