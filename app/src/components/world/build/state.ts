// Lo que decide la pantalla de armar: qué se pone, qué se saca, qué se sugiere y qué se puede deshacer. Es una función sola,
// sin pantalla ni navegador: BuildStage.tsx la usa con useReducer, y se prueba entera en tests/mundo-armar.test.mjs.
import { LANGS, type Lang } from "../../../i18n/types.ts";
import { translateMessage, type T } from "../../../i18n/format.ts";
import { nombres } from "../../../i18n/nombres.ts";
import { suggestedName, withCapacity } from "../../../world/plan.ts";
import type { Range } from "../../../world/places.ts";
import { TEMPLATE_WORLDS, nameKeys } from "../../../world/templates.ts";
import { ACCENT_IDS, EMBLEM_IDS, THEME_IDS, type OptionalPlaceId, type PlaceId, type PlaceOptions, type WorldLook, type WorldPlan } from "../../../world/types.ts";

// ---------- La forma ----------

/** Las fichas que se abren: la de cada lugar, y las de lo que vale para el evento entero. */
export type CardId = PlaceId | "people" | "when" | "where" | "look" | "more";

/** El botón que abre cada ficha: al cerrarla, el foco vuelve ahí. */
export const openerId = (card: CardId): string => `build-open-${card}`;
/** El dado: si se deshace una tirada, el foco vuelve ahí y no al campo del nombre, que en el celular abriría el teclado. */
export const DICE_ID = "build-dice";

/** Dos lugares que se ayudan. Se dice una vez, al ponerlos juntos, porque así funciona Rumbo. */
const PAIRS = [
  { id: "voteTeams", places: ["vote", "teams"] },
  { id: "fountainGate", places: ["fountain", "gate"] },
  { id: "raffleGate", places: ["raffle", "gate"] },
] as const satisfies readonly { id: string; places: readonly PlaceId[] }[];
export type PairId = (typeof PAIRS)[number]["id"];

/** Lo que el servidor puede pedir antes de guardar, y se completa en algún lugar de la pantalla. */
export type MissingField = "name" | "city" | "organizer" | "date";

/** Lo último que pasó: se dice en la pantalla y se lo dice al lector de pantalla. */
export type Notice =
  | { kind: "placed"; place: OptionalPlaceId; pair: PairId | null }
  | { kind: "removed"; place: OptionalPlaceId; undo: WorldPlan }
  | { kind: "rolled"; undo: WorldPlan }
  | { kind: "needsOne"; place: PlaceId }
  | { kind: "missing"; field: MissingField }
  /** Se sigue con lo que había quedado en la pestaña. Deshacerlo es empezar de cero, con lo que propone la plantilla. */
  | { kind: "restored"; undo?: WorldPlan }
  | { kind: "saved" }
  /** Algo que ya viene dicho por la página. */
  | { kind: "message"; text: string };

export interface BuildState {
  plan: WorldPlan;
  /** La ficha abierta. */
  card: CardId | null;
  notice: Notice | null;
  /** El logo que se subió, aunque ahora la bandera lleve un dibujo: así se lo puede volver a elegir. */
  logo: string | null;
  /** Lo que la persona sacó: no se le vuelve a sugerir. */
  declined: readonly OptionalPlaceId[];
}

/** Lo que permiten este servidor y este evento. */
export interface BuildRules {
  t: T;
  /** Los lugares que este servidor no puede cumplir: no se ofrecen. */
  without: readonly OptionalPlaceId[];
  /** Los que ya no se pueden sacar: un borrador a medio publicar con la fuente se queda con ella. */
  fixed: readonly OptionalPlaceId[];
  /** Qué hora es en una ciudad. Null si el evento ya está guardado: su zona no cambia. */
  zoneFor: ((city: string) => string) | null;
}

/** Lo que sale en una tirada: un número de 0 a 1 por cada cosa que cambia. */
export type Luck = Record<"name" | "theme" | "accent" | "emblem", number>;
export const throwDice = (): Luck => ({ name: Math.random(), theme: Math.random(), accent: Math.random(), emblem: Math.random() });

/** Lo que se escribe o se elige entero, sin nada que revisar. */
type FreeChange = Partial<Pick<WorldPlan, "name" | "startsAtLocal" | "venue" | "organizer">>;

export type BuildAction =
  | { type: "tapPlace"; id: PlaceId }
  | { type: "removePlace"; id: OptionalPlaceId }
  | { type: "undo" }
  | { type: "openCard"; card: CardId }
  | { type: "closeCard" }
  | { type: "setOptions"; place: PlaceId; options: PlaceOptions }
  | { type: "setLook"; look: Partial<WorldLook> }
  | { type: "setCity"; city: string }
  | { type: "setCapacity"; capacity: number }
  | { type: "write"; change: FreeChange }
  | { type: "roll"; luck: Luck }
  | { type: "askFor"; field: MissingField }
  | { type: "dismissNotice" }
  | { type: "saved" };

export function openBuild(plan: WorldPlan, notice: Notice | null = null): BuildState {
  return { plan, card: notice?.kind === "missing" ? CARD_FOR[notice.field] : null, notice, logo: plan.look.logoUrl, declined: [] };
}

// ---------- Lo que se puede elegir para el evento entero ----------

/** El tope es el del servidor (MAX_CAPACITY). La isla dibuja hasta trescientas personas y el número dice el total. */
export const CAPACITY_RANGE: Range = { min: 10, max: 1000, step: 10 };

const every = (step: number, from: number, to: number): number[] => Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
/** Las paradas de la barra: de a diez hasta cien, y después más largas. En un evento de quinientos, diez más no cambian nada. */
export const CAPACITY_STOPS: readonly number[] = [...every(10, 10, 100), ...every(20, 120, 300), ...every(50, 350, 1000)];

/** La parada más cercana a un cupo cualquiera. */
export function nearestStop(capacity: number): number {
  const distance = (stop: number) => Math.abs(stop - capacity);
  return CAPACITY_STOPS.reduce((best, stop, i) => (distance(stop) < distance(CAPACITY_STOPS[best]!) ? i : best), 0);
}

/** Un paso de más o de menos. Cae siempre en un número redondo, y lo que ya estaba pasado del tope puede bajar. */
export function stepped(value: number, { min, max, step }: Range, direction: 1 | -1): number {
  const next = direction === 1 ? (Math.floor(value / step) + 1) * step : (Math.ceil(value / step) - 1) * step;
  return Math.min(Math.max(next, min), Math.max(max, value));
}

// ---------- Lo que se sugiere ----------

/** El lugar que conviene sumar ahora, o null si ya no hay nada que sugerir. */
export function nextSuggestion({ plan, declined }: BuildState, { without }: Pick<BuildRules, "without">): OptionalPlaceId | null {
  const isTaken = (id: OptionalPlaceId) => plan.places.includes(id) || declined.includes(id) || without.includes(id);
  return TEMPLATE_WORLDS[plan.template].suggests.find((id) => !isTaken(id)) ?? null;
}

function nameTranslator(lang: Lang): T {
  return (key, vars) => translateMessage(nombres[lang], key, vars);
}

function suggestedNames(t: T, { template, city }: WorldPlan): string[] {
  return nameKeys(template).map((_, turn) => suggestedName(t, template, city, turn));
}

/** Si se cambió de idioma en el medio, el nombre sugerido pasa al de ahora. El que escribió la persona queda como está. */
export function inLanguage(plan: WorldPlan, lang: Lang): WorldPlan {
  for (const other of LANGS) {
    const turn = suggestedNames(nameTranslator(other), plan).indexOf(plan.name);
    if (turn >= 0) return { ...plan, name: suggestedName(nameTranslator(lang), plan.template, plan.city, turn) };
  }
  return plan;
}

/** Dónde se completa cada cosa. El nombre está siempre a la vista: no tiene ficha. */
const CARD_FOR: Record<MissingField, CardId | null> = { name: null, city: "where", organizer: "gate", date: "when" };

// ---------- Lo que pasa al tocar ----------

/** Un cambio en el evento. Lo que se podía deshacer ya no: el plan de antes no tiene este cambio. */
function withPlan(state: BuildState, plan: WorldPlan, notice: Notice | null = null): BuildState {
  return { ...state, plan, notice };
}

function tapPlace(state: BuildState, id: PlaceId): BuildState {
  const { plan, card } = state;
  if (id === "gate" || plan.places.includes(id)) return { ...state, card: card === id ? null : id, notice: null };
  const places: PlaceId[] = ["gate", ...plan.places, id];
  const pair = PAIRS.find((each) => each.places.some((place) => place === id) && each.places.every((place) => places.includes(place)));
  const next = withPlan(state, { ...plan, places: [...plan.places, id] }, { kind: "placed", place: id, pair: pair?.id ?? null });
  return { ...next, card: null };
}

function removePlace(state: BuildState, id: OptionalPlaceId, { fixed }: BuildRules): BuildState {
  const { plan, declined } = state;
  if (!plan.places.includes(id) || fixed.includes(id)) return state;
  const next = withPlan(state, { ...plan, places: plan.places.filter((place) => place !== id) }, { kind: "removed", place: id, undo: plan });
  return { ...next, card: null, declined: [...new Set([...declined, id])] };
}

/** Si un lugar quedaría puesto sin nada adentro: una mesa que no sirve nada, un escenario sin nadie. */
function isLeftEmpty(place: PlaceId, { food, stage }: PlaceOptions): boolean {
  if (place === "food") return food.meals.length === 0 && food.dinner === "no";
  return place === "stage" && stage.roles.length === 0;
}

function setOptions(state: BuildState, place: PlaceId, options: PlaceOptions): BuildState {
  if (isLeftEmpty(place, options)) return { ...state, notice: { kind: "needsOne", place } };
  return withPlan(state, { ...state.plan, options });
}

/** El nombre sugerido lleva la ciudad y la sigue. El que escribió la persona no se toca. La hora pasa a ser la de esa ciudad. */
function setCity(state: BuildState, city: string, { t, zoneFor }: BuildRules): BuildState {
  const { plan } = state;
  const moved = { ...plan, city, timezone: zoneFor?.(city) ?? plan.timezone };
  const turn = suggestedNames(t, plan).indexOf(plan.name);
  return withPlan(state, turn < 0 ? moved : { ...moved, name: suggestedName(t, plan.template, city, turn) });
}

/** De una lista, cualquiera menos el que está: así cada tirada cambia algo. */
function another<V>(values: readonly V[], now: V, luck: number): V {
  const others = values.filter((value) => value !== now);
  return others[Math.floor(luck * others.length)] ?? now;
}

/** Cada cuántas tiradas cambia también el mundo: en todas marearía. */
const NEW_WORLD_CHANCE = 1 / 3;

/** El dado tira la isla entera: el nombre, el color, la bandera y, a veces, el mundo. Lo que es de la persona se queda. */
function roll(state: BuildState, luck: Luck, { t }: BuildRules): BuildState {
  const { plan } = state;
  const names = suggestedNames(t, plan);
  const isOwnName = plan.name.trim() !== "" && !names.includes(plan.name);
  const look: WorldLook = {
    theme: luck.theme < NEW_WORLD_CHANCE ? another(THEME_IDS, plan.look.theme, 0) : plan.look.theme,
    accent: another(ACCENT_IDS, plan.look.accent, luck.accent),
    emblem: another(EMBLEM_IDS, plan.look.emblem, luck.emblem),
    logoUrl: plan.look.logoUrl,
  };
  const name = isOwnName ? plan.name : another(names, plan.name, luck.name);
  return withPlan(state, { ...plan, name, look }, { kind: "rolled", undo: plan });
}

function setLook(state: BuildState, change: Partial<WorldLook>): BuildState {
  const look = { ...state.plan.look, ...change };
  return { ...withPlan(state, { ...state.plan, look }), logo: look.logoUrl ?? state.logo };
}

export function reduceBuild(state: BuildState, action: BuildAction, rules: BuildRules): BuildState {
  switch (action.type) {
    case "tapPlace":
      return tapPlace(state, action.id);
    case "removePlace":
      return removePlace(state, action.id, rules);
    case "undo":
      return state.notice && "undo" in state.notice && state.notice.undo ? withPlan(state, state.notice.undo) : state;
    case "openCard":
      return { ...state, card: state.card === action.card ? null : action.card, notice: null };
    case "closeCard":
      return { ...state, card: null };
    case "setOptions":
      return setOptions(state, action.place, action.options);
    case "setLook":
      return setLook(state, action.look);
    case "setCity":
      return setCity(state, action.city, rules);
    case "setCapacity":
      return withPlan(state, withCapacity(state.plan, action.capacity));
    case "write":
      return withPlan(state, { ...state.plan, ...action.change });
    case "roll":
      return roll(state, action.luck, rules);
    case "askFor":
      return { ...state, card: CARD_FOR[action.field], notice: { kind: "missing", field: action.field } };
    case "dismissNotice":
      return { ...state, notice: null };
    case "saved":
      return { ...state, card: null, notice: { kind: "saved" } };
  }
}
