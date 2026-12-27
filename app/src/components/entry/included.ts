// Lo que incluye un evento, listo para dibujar: qué lugar de la isla le toca a cada cosa, y las comidas de varios días juntas.
import type { T } from "../../i18n/index.ts";
import { parseMeal } from "../../lib/plantillas.ts";
import type { Benefit } from "../../server/repo.ts";
import type { PlaceId } from "../../world/types.ts";

export interface IncludedThing {
  id: string;
  name: string;
  place: PlaceId;
  /** Cuántas veces: tres almuerzos de un evento de tres días son un dibujo y un 3. */
  times: number;
  /** "con la entrada Con almuerzo", o que se sortea. Null si viene con todas. */
  detail: string | null;
}

type Given = Pick<Benefit, "id" | "name" | "kind" | "templateKey">;

const MEAL_PLACES: Record<string, PlaceId> = { breakfast: "coffee", snack: "coffee", lunch: "food", dinner: "food" };
const KIND_PLACES: Record<Benefit["kind"], PlaceId> = { lunch: "food", merch: "shirts", prize: "raffle", other: "booths" };

export function placeFor({ kind, templateKey }: Pick<Given, "kind" | "templateKey">): PlaceId {
  const meal = templateKey ? parseMeal(templateKey) : null;
  if (meal) return MEAL_PLACES[meal.base]!;
  return templateKey === "sponsorCoffee" ? "coffee" : KIND_PLACES[kind];
}

/** Una cosa por dibujo, en el orden en que vienen. La misma comida de cada día se cuenta en vez de repetirse. */
export function drawIncluded(t: T, given: readonly { benefit: Given; detail: string | null }[]): IncludedThing[] {
  const things = new Map<string, IncludedThing>();
  for (const { benefit, detail } of given) {
    const meal = benefit.templateKey ? parseMeal(benefit.templateKey) : null;
    const key = meal?.day ? `${meal.base} ${detail ?? ""}` : benefit.id;
    const known = things.get(key);
    if (known) known.times += 1;
    else things.set(key, { id: benefit.id, name: meal?.day ? t(`kit.beneficio.${meal.base}`) : benefit.name, place: placeFor(benefit), times: 1, detail });
  }
  return [...things.values()];
}
