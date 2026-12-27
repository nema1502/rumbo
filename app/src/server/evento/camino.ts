// Lo que el servidor le da al camino de una credencial (components/world/path): cómo se ve la isla de su evento, en qué
// lugar se entrega cada cosa y cómo va en los que no son un canje. Lo demás ya lo trae la credencial.
import { boothsOf, teamOf } from "../../components/world/path/from-cards.ts";
import type { PassPathData } from "../../components/world/path/stops.ts";
import { stationCodesExpired } from "../../lib/station-code.ts";
import { itemOf, placeOf } from "../../world/credentials.ts";
import type { PlaceId } from "../../world/types.ts";
import { describeForLog } from "../log.ts";
import type { EventRecord, PassBenefit } from "../repo.ts";
import type { PassRoute } from "../stands.ts";
import { eventWorld } from "../world/event-world.ts";
import type { PassTeamState } from "./equipo.ts";

/** Dónde se busca un beneficio en la isla. Null si no es de ningún lugar: sale en la lista de canjes y no en el camino. */
export function benefitPlace(benefit: PassBenefit, { teamSignup }: Pick<EventRecord, "teamSignup">, routePrizeId: string | null): PlaceId | null {
  const { id, kind, templateKey, source } = benefit;
  if (id === routePrizeId) return "booths";
  // En un evento con equipos, el premio que se sumó a mano es el del equipo que ganó.
  if (kind === "prize") return teamSignup && templateKey === null && source !== "raffle" ? "teams" : "raffle";
  // Lo que no salió de una plantilla no tiene clave: el almuerzo y la polera se reconocen por lo que son.
  return placeOf(itemOf(templateKey ?? kind)) ?? null;
}

/** Si no se pudo leer la isla, la credencial sale igual, sin el camino. */
export async function passPath(event: EventRecord, route: PassRoute | null, team: PassTeamState | null): Promise<PassPathData | undefined> {
  try {
    const { look, places } = await eventWorld(event);
    // Cuando los puestos dejan de abrir ya no se canjea nada. Las votaciones que haya las cuenta su tarjeta.
    const isOver = stationCodesExpired(event);
    const willVote = places.includes("vote") && !isOver;
    return { look, places, booths: route && boothsOf(route), team: team && teamOf(team), vote: willVote ? { progress: "waiting" } : null, isOver };
  } catch (error) {
    console.warn(`[camino] No se pudo leer la isla del evento ${event.id}: ${describeForLog(error)}`);
    return undefined;
  }
}
