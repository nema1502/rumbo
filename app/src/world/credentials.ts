// Quién recibe qué en la isla: qué le da cada lugar a cada credencial y, al revés, qué lugares muestran unas credenciales
// ya guardadas. Los tipos de credencial y sus beneficios son los de las plantillas (lib/plantillas.ts).
import { SLOTS, parseMeal, type Slot } from "../lib/plantillas.ts";
import { CREW_IDS, MEAL_IDS } from "./places.ts";
import type { CrewId, OptionalPlaceId, PlaceOptions, WorldPlan } from "./types.ts";

/** Quienes ayudan: todo el escenario menos quien auspicia, que viene como invitado. */
const HELPERS: readonly Slot[] = CREW_IDS.filter((role) => role !== "sponsor");
/** De quienes ayudan, los que llevan la polera del equipo en vez de la del evento. */
const STAFF: readonly Slot[] = ["volunteer", "organizer"];

/** Dónde se entrega cada beneficio. El premio no está: se gana en el sorteo, no viene con la credencial. */
const PLACE_OF: Readonly<Partial<Record<string, OptionalPlaceId>>> = {
  breakfast: "food",
  lunch: "food",
  snack: "food",
  dinner: "food",
  sponsorCoffee: "coffee",
  merch: "shirts",
  staffMerch: "shirts",
};

/** Un beneficio sin el día: en la isla, "lunch-1" y "lunch-2" son el mismo almuerzo. */
export function itemOf(benefitKey: string): string {
  return parseMeal(benefitKey)?.base ?? benefitKey;
}

export function placeOf(item: string): OptionalPlaceId | undefined {
  return PLACE_OF[item];
}

export function hasPlace(plan: WorldPlan, id: OptionalPlaceId): boolean {
  return plan.places.includes(id);
}

/** Lo que la isla le da a una credencial: lo que se come, el café de quien auspicia y la polera. */
export function givenTo(slot: Slot, plan: WorldPlan): ReadonlySet<string> {
  const { food, shirts } = plan.options;
  const helps = HELPERS.includes(slot);
  const given = new Set<string>();
  if (hasPlace(plan, "food")) {
    for (const meal of food.meals) given.add(meal);
    if (food.dinner === "everyone" || (food.dinner === "crew" && helps)) given.add("dinner");
  }
  if (hasPlace(plan, "coffee") && !helps) given.add("sponsorCoffee");
  if (hasPlace(plan, "shirts") && (shirts.for === "everyone" || helps)) given.add(STAFF.includes(slot) ? "staffMerch" : "merch");
  return given;
}

/**
 * Quién más lleva credencial, además de quien asiste. Si la cena o las poleras son para quienes ayudan y no quedó nadie,
 * va la organización: siempre hay alguien que organiza, y lo que está en la isla tiene que llegarle a alguien.
 */
export function crewOf(plan: WorldPlan): CrewId[] {
  const { food, shirts, stage } = plan.options;
  const roles = hasPlace(plan, "stage") ? stage.roles : [];
  const helpersGetDinner = hasPlace(plan, "food") && food.dinner === "crew";
  const helpersGetShirts = hasPlace(plan, "shirts") && shirts.for === "crew";
  const nobodyHelps = !roles.some((role) => HELPERS.includes(role));
  const organizerStepsIn = nobodyHelps && (helpersGetDinner || helpersGetShirts);
  return CREW_IDS.filter((role) => roles.includes(role) || (role === "organizer" && organizerStepsIn));
}

// ---------- De las credenciales a la isla ----------

/** Un tipo de credencial, y las claves de lo que trae. */
export interface Credential {
  slot: Slot;
  included: boolean;
  benefits: readonly string[];
}

/** Lo que se ve en la isla de unas credenciales. */
export interface ShownCredentials {
  /** Los lugares donde alguna de ellas recibe algo. */
  places: ReadonlySet<OptionalPlaceId>;
  food: PlaceOptions["food"];
  shirtsFor: PlaceOptions["shirts"]["for"];
  roles: CrewId[];
}

/** Lee las credenciales que propone una plantilla, o las de un borrador guardado. */
export function readCredentials(credentials: readonly Credential[]): ShownCredentials {
  const included = credentials.filter((credential) => credential.included);
  const givenToAny = (slots: readonly Slot[]) =>
    new Set(included.filter(({ slot }) => slots.includes(slot)).flatMap(({ benefits }) => benefits.map(itemOf)));
  const attendee = givenToAny(["attendee"]);
  const helpers = givenToAny(HELPERS);
  return {
    places: new Set([...givenToAny(SLOTS)].map(placeOf).filter((place) => place !== undefined)),
    food: {
      meals: MEAL_IDS.filter((meal) => attendee.has(meal)),
      dinner: attendee.has("dinner") ? "everyone" : helpers.has("dinner") ? "crew" : "no",
    },
    shirtsFor: attendee.has("merch") ? "everyone" : "crew",
    roles: CREW_IDS.filter((role) => included.some(({ slot }) => slot === role)),
  };
}
