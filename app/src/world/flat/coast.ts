// La costa de la isla. No es un dibujo fijo: sale de los lugares puestos. Cada lugar es un pedazo redondo de tierra, y
// donde dos se acercan la orilla se funde en una curva, como en el motor (engine/). Un evento con cuatro lugares y uno
// con nueve tienen islas distintas.
import { placePoint } from "../places.ts";
import type { OptionalPlaceId, PlaceId } from "../types.ts";
import { onPaper, type Point } from "./view.ts";

const CENTER_RADIUS = 6.3;
/** La fuente va en el centro, que ya es tierra. */
const PLACE_RADIUS: Record<Exclude<PlaceId, "fountain">, number> = {
  gate: 3, food: 3.5, coffee: 3.3, shirts: 3.4, booths: 3.6, raffle: 3.4, stage: 3.8, vote: 3.1, teams: 3.5,
};
/** Desde qué distancia dos pedazos de tierra se funden. */
const BLEND = 2.4;
/** Hasta dónde puede llegar la tierra, y de a cuánto se la busca desde afuera. */
const FARTHEST = 16;
const STRIDE = 0.3;

interface Patch {
  x: number;
  z: number;
  radius: number;
}

/** Las entradas y salidas del pedazo del centro: sin ellas sería un círculo perfecto. */
const ripple = (angle: number): number => 0.26 * Math.sin(3 * angle + 1.1) + 0.17 * Math.sin(5 * angle + 0.3) + 0.09 * Math.sin(9 * angle);

function patchesOf(places: readonly OptionalPlaceId[]): Patch[] {
  const ids: PlaceId[] = ["gate", ...places];
  return ids.flatMap((id) => (id === "fountain" ? [] : [{ ...placePoint(id), radius: PLACE_RADIUS[id] }]));
}

/** A cuánto está un punto de la orilla: positivo en la tierra y negativo en el agua. */
function shoreDistance(x: number, z: number, angle: number, patches: readonly Patch[]): number {
  let distance = CENTER_RADIUS + ripple(angle) - Math.hypot(x, z);
  for (const patch of patches) {
    const own = patch.radius - Math.hypot(x - patch.x, z - patch.z);
    const overlap = Math.max(0, BLEND - Math.abs(distance - own));
    distance = Math.max(distance, own) + (overlap * overlap) / (4 * BLEND);
  }
  return distance;
}

/**
 * El contorno a una distancia de la orilla: 0 es la orilla misma, los positivos van tierra adentro y los negativos, en el
 * agua. Se busca desde afuera hacia el centro, en `steps` direcciones.
 */
export function coastline(places: readonly OptionalPlaceId[], offset: number, steps: number): Point[] {
  const patches = patchesOf(places);
  return Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    const at = (radius: number) => shoreDistance(Math.sin(angle) * radius, Math.cos(angle) * radius, angle, patches);
    let outside = FARTHEST;
    while (outside > STRIDE && at(outside - STRIDE) < offset) outside -= STRIDE;
    // Entre los dos últimos pasos el cambio es casi recto: con una regla de tres alcanza.
    const [near, far] = [at(outside - STRIDE), at(outside)];
    const radius = outside - (STRIDE * (offset - far)) / (near - far || 1);
    return onPaper(Math.sin(angle) * radius, Math.cos(angle) * radius);
  });
}
