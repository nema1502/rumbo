// Los lugares de la isla con el evento andando. La página se abre con los que hay en ese momento, y puede quedar abierta todo
// el día: lo que se sumó después, como una votación que se abrió recién, se nota en los totales.
import { TABLE_IDS, type OptionalPlaceId, type WorldState } from "../../../world/types.ts";

/** Los de `places` y los que están en uso y faltaban. Si no faltaba ninguno, la misma lista. */
export function withPlacesInUse(places: OptionalPlaceId[], { handed, stamps, raffle, vote, sponsor }: WorldState): OptionalPlaceId[] {
  const inUse = new Map<OptionalPlaceId, boolean>([
    ...TABLE_IDS.map((table) => [table, handed[table] !== undefined] as const),
    ["booths", stamps > 0],
    ["raffle", raffle !== null],
    ["vote", vote !== null],
    ["fountain", sponsor !== null],
  ]);
  const missing = [...inUse.keys()].filter((id) => inUse.get(id) && !places.includes(id));
  return missing.length > 0 ? [...places, ...missing] : places;
}
