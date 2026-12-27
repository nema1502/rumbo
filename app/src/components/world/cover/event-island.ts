// La isla de un evento para sus tapas: cómo se ve, qué lugares tiene y cuánta gente hay. La lee server/evento/tapa.ts, y la
// dibujan la página del evento, la lista y la imagen de compartir.
import type { OptionalPlaceId, WorldLook } from "../../../world/types.ts";

export interface EventIsland {
  look: WorldLook;
  places: readonly OptionalPlaceId[];
}

/** La isla con su gente. Son totales: ni nombres, ni quién. */
export interface EventCoverData extends EventIsland {
  registered: number;
  entered: number;
}

/** Quienes se inscribieron y todavía no entraron: esperan en el aro. */
export const waitingOf = ({ registered, entered }: EventCoverData): number => Math.max(0, registered - entered);
