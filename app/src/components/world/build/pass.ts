// La credencial de muestra: qué va a decir la de quien asiste con lo que hay en la isla. Los nombres son los que se van a
// guardar (los de la plantilla): lo que se ve acá es lo que la gente recibe.
import type { Lang, T } from "../../../i18n/index.ts";
import { TEMPLATES, benefitDef, slotName } from "../../../lib/plantillas.ts";
import { joinList } from "../../../server/evento/fecha.ts";
import { crewOf, givenTo, hasPlace } from "../../../world/credentials.ts";
import { MEAL_IDS, placeKey } from "../../../world/places.ts";
import type { OptionalPlaceId, WorldPlan } from "../../../world/types.ts";

export interface PassLine {
  place: OptionalPlaceId;
  text: string;
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Lo que se come, como frase: "Desayuno, almuerzo y cena, cada día". Null si a quien asiste no le toca nada. */
function mealsLine(t: T, lang: Lang, plan: WorldPlan, given: ReadonlySet<string>): string | null {
  const meals = [...MEAL_IDS, "dinner"].filter((meal) => given.has(meal)).map((meal) => benefitDef(meal, lang)?.name ?? meal);
  if (meals.length === 0) return null;
  const list = joinList(lang, meals.map((meal, i) => (i === 0 ? meal : lowerFirst(meal))));
  return TEMPLATES[plan.template].days > 1 ? t("mundo.armar.pase.cadaDia", { comidas: list }) : list;
}

/** La polera, o el kit si es un taller. Si no alcanza para todas las personas, se dice cuántas hay. */
function shirtLine(t: T, lang: Lang, { template, capacity, options }: WorldPlan): string {
  const name = benefitDef("merch", lang, template)?.name ?? "";
  const { count } = options.shirts;
  return count < capacity ? t("mundo.armar.pase.hay", { cosa: name, n: count }) : name;
}

/** Lo que trae la credencial de quien asiste, en el orden en que lo va a usar. */
export function passLines(t: T, lang: Lang, plan: WorldPlan): PassLine[] {
  const given = givenTo("attendee", plan);
  const lines: [OptionalPlaceId, string | null | false][] = [
    ["food", mealsLine(t, lang, plan, given)],
    ["coffee", given.has("sponsorCoffee") && t("mundo.armar.pase.cafe")],
    ["shirts", given.has("merch") && shirtLine(t, lang, plan)],
    ["teams", hasPlace(plan, "teams") && t("mundo.armar.pase.equipo")],
    ["booths", hasPlace(plan, "booths") && t("mundo.armar.pase.stands", { n: plan.options.booths.count })],
    ["vote", hasPlace(plan, "vote") && t("mundo.armar.pase.voto")],
    ["raffle", hasPlace(plan, "raffle") && t("mundo.armar.pase.sorteo")],
  ];
  return lines.flatMap(([place, text]) => (text ? [{ place, text }] : []));
}

/** Cómo se llama la credencial de quien asiste: "Participante" en la hackatón, "Asistente" en lo demás. */
export function attendeeName(lang: Lang, { template }: WorldPlan): string {
  return slotName(TEMPLATES[template], "attendee", lang);
}

/** Quién más lleva credencial, como frase, o null si nadie más. */
export function crewSentence(t: T, lang: Lang, plan: WorldPlan): string | null {
  const crew = crewOf(plan).map((role) => lowerFirst(t(placeKey("stage", "roles", role))));
  return crew.length === 0 ? null : t("mundo.armar.pase.tambien", { quienes: joinList(lang, crew) });
}
