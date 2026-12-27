// Lo que el servidor le da al camino de una credencial (components/world/path): cómo se ve la isla de su evento, en qué
// lugar se entrega cada cosa y cómo va en los que no son un canje. Lo demás ya lo trae la credencial.
import { boothsOf, teamOf, type PassPathData } from "../../components/world/path/stops.ts";
import { stationCodesExpired } from "../../lib/station-code.ts";
import { itemOf, placeOf } from "../../world/credentials.ts";
import type { PlaceId } from "../../world/types.ts";
import { describeForLog } from "../log.ts";
import type { EventRecord, PassBenefit } from "../repo.ts";
import type { PassRoute } from "../stands.ts";
import { eventWorld } from "../world/event-world.ts";
import type { PassTeamState } from "./equipo.ts";

/** Dónde se busca un beneficio en la isla. Null si no es de ningún lugar: sale en la lista de canjes y no en el camino. */
export function benefitPlace(benefit: PassBenefit, event: Pick<EventRecord, "template" | "teamSignup">, routePrizeId: string | null): PlaceId | null {
  if (benefit.id === routePrizeId) return "booths";
  if (benefit.kind === "prize") {
    // Un premio que se sumó a mano, en un evento con equipos, es el del equipo que ganó.
    const isForTeams = event.teamSignup && benefit.templateKey === null && benefit.source !== "raffle";
    return isForTeams ? "teams" : "raffle";
  }
  // Un evento armado a mano no tiene claves: el almuerzo y la polera se reconocen por lo que son.
  const key = benefit.templateKey ?? (event.template === null ? benefit.kind : null);
  return key === null ? null : (placeOf(itemOf(key)) ?? null);
}

/** Si no se pudo leer la isla, la credencial sale igual, sin el camino. */
export async function passPath(event: EventRecord, route: PassRoute | null, team: PassTeamState | null): Promise<PassPathData | undefined> {
  try {
    const { look, places } = await eventWorld(event);
    // Las votaciones que haya las cuenta su tarjeta, que se pone al día sola. Con el evento terminado ya no se abre ninguna.
    const willVote = places.includes("vote") && !stationCodesExpired(event);
    return { look, booths: route && boothsOf(route), team: team && teamOf(team), vote: willVote ? { progress: "waiting" } : null };
  } catch (error) {
    console.warn(`[camino] No se pudo leer la isla del evento ${event.id}: ${describeForLog(error)}`);
    return undefined;
  }
}
