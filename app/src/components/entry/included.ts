// Lo que incluye un evento, listo para dibujar: qué lugar de la isla le toca a cada cosa, en qué renglón va, y las comidas de varios días
// juntas.
import type { T } from "../../i18n/index.ts";
import { parseMeal } from "../../lib/plantillas.ts";
import type { IncludedDetail } from "../../server/evento/incluye.ts";
import type { Benefit } from "../../server/repo.ts";
import type { PlaceId } from "../../world/types.ts";

export interface IncludedThing {
  id: string;
  name: string;
  place: PlaceId;
  /** Cuántas veces: tres almuerzos de un evento de tres días son un dibujo y un 3. */
  times: number;
  /** Con qué entrada viene, si no es con todas, o que se sortea. */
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

/** Lo que viene solo con entradas que tienen su renglón se dibuja ahí. Lo demás va arriba, con lo de todo el evento. */
export function isInItsRow(detail: IncludedDetail | null, rows: ReadonlySet<string>): boolean {
  return detail?.kind === "con" && detail.tickets.every(({ id }) => rows.has(id));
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
