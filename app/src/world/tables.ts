// Las mesas de la isla: qué canjes del evento entrega cada una y cuánto lleva. Lo usan el servidor, para los totales; la
// pantalla en vivo, para decir de qué es cada número, y "El día otra vez".
import { itemOf, placeOf } from "./credentials.ts";
import { TABLE_IDS, type TableId, type WorldState } from "./types.ts";

/** Un canje del evento que no es un premio, y cuántas personas ya lo retiraron. */
export interface Served {
  id: string;
  name: string;
  kind: "lunch" | "merch" | "other";
  /** Qué es en su plantilla ("lunch-2", "sponsorCoffee"), o null si lo sumó quien organiza. */
  templateKey: string | null;
  delivered: number;
}

const isTable = (place: string | undefined): place is TableId => TABLE_IDS.some((table) => table === place);

/** La mesa que lo entrega, o null si en la isla no tiene una: una foto, una taza. */
export function tableOf({ kind, templateKey }: Pick<Served, "kind" | "templateKey">): TableId | null {
  const place = templateKey === null ? undefined : placeOf(itemOf(templateKey));
  if (isTable(place)) return place;
  if (kind === "lunch") return "food";
  return kind === "merch" ? "shirts" : null;
}

/**
 * Lo que una mesa está entregando ahora. La de la comida va de a una franja: la última que empezó a servirse, porque sumar
 * el desayuno con el almuerzo no dice nada. Quien retira tarde su almuerzo no la hace volver atrás.
 */
export function servingNow<S extends Served>(served: readonly S[], table: TableId): S[] {
  const here = served.filter((benefit) => tableOf(benefit) === table);
  if (table !== "food") return here;
  const meal = here.findLast(({ delivered }) => delivered > 0) ?? here[0];
  return meal ? [meal] : [];
}

/** Cuánto entregó cada mesa. Falta la que el evento no tiene. */
export function handedOut(served: readonly Served[]): WorldState["handed"] {
  const handed: WorldState["handed"] = {};
  for (const table of TABLE_IDS) {
    const now = servingNow(served, table);
    if (now.length > 0) handed[table] = now.reduce((total, { delivered }) => total + delivered, 0);
  }
  return handed;
}
