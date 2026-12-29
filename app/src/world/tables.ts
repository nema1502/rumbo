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

/**
 * La mesa que lo entrega, o null si en la isla no tiene una: una foto, una taza. Lo que sumó quien organiza no tiene clave de
 * plantilla: el almuerzo y la polera se reconocen por lo que son.
 */
export function tableOf({ kind, templateKey }: { kind: string; templateKey: string | null }): TableId | null {
  return (templateKey === null ? undefined : placeOf(itemOf(templateKey))) ?? placeOf(kind) ?? null;
}

/**
 * Lo que una mesa está entregando ahora. La de la comida va de a una franja: la última que empezó a servirse, porque sumar
 * el desayuno con el almuerzo no dice nada. Quien retira tarde su almuerzo no la hace volver atrás.
 */
export function servingNow<S extends Served>(served: readonly S[], table: TableId): S[] {
  const here = served.filter((benefit) => tableOf(benefit) === table);
  if (table !== "food") return here;
  const meal = here.filter(({ delivered }) => delivered > 0).at(-1) ?? here[0];
  return meal ? [meal] : [];
}

/**
 * Qué se está sirviendo, si ese día hay más de una comida: "Desayuno" y después "Almuerzo", cada una con su cuenta. En una
 * hackatón de dos días el canje se llama "Desayuno, día 1": en el cartel el día sobra, porque es hoy.
 */
export function mealName(served: readonly Served[]): string | null {
  const meals = served.filter((benefit) => tableOf(benefit) === "food");
  return meals.length > 1 ? servingNow(served, "food")[0]!.name.split(",")[0]! : null;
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
