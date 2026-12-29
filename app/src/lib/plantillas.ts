// Las plantillas de evento, en datos: DevFest, Build with AI, Día de la Mujer, hackatón, meetup y taller. Cada una trae
// los beneficios típicos (almuerzo, refrigerio, merch, café del auspiciante, el premio del sorteo), los tipos de
// credencial con lo que le toca a cada uno y los puestos del escáner, que salen de los beneficios.
// Los eventos son gratis por defecto; lo pago (entrada con polera, kit del taller) es opcional y viene apagado.
// Las leen el servidor, que crea el evento (server/kit/plantillas.ts), y la isla donde se arma, en el navegador: por eso
// acá no se importa nada de Node ni de la base.
import { credenciales } from "../i18n/credenciales.ts";
import { translateMessage, type Vars } from "../i18n/format.ts";
import type { Lang } from "../i18n/types.ts";
import type { BenefitKind } from "../server/repo.ts";
import type { CredentialKind } from "./credential-kinds.ts";

function translate(lang: Lang, key: string, vars?: Vars): string {
  return translateMessage(credenciales[lang], key, vars);
}

export const TEMPLATE_IDS = ["devfest", "build-with-ai", "iwd", "hackaton", "meetup", "taller"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export function isTemplateId(value: unknown): value is TemplateId {
  return typeof value === "string" && (TEMPLATE_IDS as readonly string[]).includes(value);
}

/** Los lugares de credencial que ofrece una plantilla: uno por tipo, y una entrada paga opcional. */
export type Slot = "attendee" | "attendeePaid" | "speaker" | "mentor" | "judge" | "volunteer" | "organizer" | "sponsor";
export const SLOTS: readonly Slot[] = ["attendee", "attendeePaid", "speaker", "mentor", "judge", "volunteer", "organizer", "sponsor"];

export const SLOT_KIND: Record<Slot, CredentialKind> = {
  attendee: "attendee",
  attendeePaid: "attendee",
  speaker: "speaker",
  mentor: "mentor",
  judge: "judge",
  volunteer: "volunteer",
  organizer: "organizer",
  sponsor: "sponsor",
};

export function isSlot(value: unknown): value is Slot {
  return typeof value === "string" && (SLOTS as readonly string[]).includes(value);
}

/** Lo más largo que puede ser el nombre del evento, la ciudad, el lugar o quién organiza. */
export const EVENT_TEXT_MAX = 80;

/** Lo que cuesta la entrada paga cuando se la enciende, en USDC de prueba. */
export const DEFAULT_PAID_PRICE = 10;

export interface SlotSpec {
  /** Si la plantilla la propone encendida. */
  included: boolean;
  /** Los beneficios que trae, por clave y en el orden en que se canjean. */
  benefits: string[];
  /** La clave del nombre propio de este tipo en esta plantilla ("Participante" en la hackatón). */
  nameKey?: string;
}

export interface TemplateSpec {
  id: TemplateId;
  nameKey: string;
  descriptionKey: string;
  /** Cuántos días dura: las comidas se canjean una por franja y por día. */
  days: number;
  /** Cuántas horas dura el último día, para proponer la hora de fin. */
  hours: number;
  capacity: number;
  /** Se inscribe por equipos (la hackatón). */
  teamSignup: boolean;
  /** Todos los beneficios que se pueden elegir al armar, en orden: los que la plantilla propone y los que no. */
  benefitOrder: string[];
  slots: Record<Slot, SlotSpec>;
}

// ---------- Los beneficios ----------

export interface BenefitDef {
  key: string;
  kind: BenefitKind;
  name: string;
  /** Dónde se canjea: el puesto del escáner. */
  place: string;
}

const MEAL_BASES = ["breakfast", "lunch", "snack", "dinner"] as const;
type MealBase = (typeof MEAL_BASES)[number];

const MEAL_KIND: Record<MealBase, BenefitKind> = { breakfast: "other", lunch: "lunch", snack: "other", dinner: "other" };

interface FixedBenefit {
  kind: BenefitKind;
  nameKey: string;
  placeKey: string;
}

const FIXED_BENEFITS: Record<string, FixedBenefit> = {
  merch: { kind: "merch", nameKey: "kit.beneficio.polera", placeKey: "kit.puesto.merch" },
  staffMerch: { kind: "merch", nameKey: "kit.beneficio.poleraStaff", placeKey: "kit.puesto.merch" },
  sponsorCoffee: { kind: "other", nameKey: "kit.beneficio.cafe", placeKey: "kit.puesto.auspiciante" },
  prize: { kind: "prize", nameKey: "kit.beneficio.premio", placeKey: "kit.puesto.premios" },
};

const MEAL_KEY_RE = /^(breakfast|lunch|snack|dinner)(?:-(\d+))?$/;

/** "lunch" o "lunch-2": la comida y, si el evento dura varios días, el día. Null si la clave no es de una comida. */
export function parseMeal(key: string): { base: MealBase; day: number | null } | null {
  const match = MEAL_KEY_RE.exec(key);
  return match ? { base: match[1] as MealBase, day: match[2] ? Number(match[2]) : null } : null;
}

/** Si una clave de plantilla es una comida: desayuno, almuerzo, refrigerio o cena, de cualquier día. */
export function isMealKey(key: string | null | undefined): boolean {
  return Boolean(key && MEAL_KEY_RE.test(key));
}

/** El beneficio de esa clave, con su nombre y su puesto en el idioma pedido. Null si la clave no existe. */
export function benefitDef(key: string, lang: Lang, templateId?: TemplateId | null): BenefitDef | null {
  const meal = parseMeal(key);
  if (meal) {
    const comida = translate(lang, `kit.beneficio.${meal.base}`);
    const name = meal.day ? translate(lang, "kit.beneficio.comidaDia", { comida, dia: meal.day }) : comida;
    return { key, kind: MEAL_KIND[meal.base], name, place: translate(lang, `kit.puesto.${meal.base}`) };
  }
  const fixed = FIXED_BENEFITS[key];
  if (!fixed) return null;
  // El taller entrega un kit en vez de una polera.
  const nameKey = key === "merch" && templateId === "taller" ? "kit.beneficio.kitTaller" : fixed.nameKey;
  return { key, kind: fixed.kind, name: translate(lang, nameKey), place: translate(lang, fixed.placeKey) };
}

// ---------- Las plantillas ----------

/** Las claves de las comidas de un evento de `days` días: una por franja y por día. */
function mealKeys(days: number, bases: readonly MealBase[]): string[] {
  const keys: string[] = [];
  for (let day = 1; day <= days; day++) {
    for (const base of MEAL_BASES) if (bases.includes(base)) keys.push(days > 1 ? `${base}-${day}` : base);
  }
  return keys;
}

interface Recipe {
  id: TemplateId;
  days?: number;
  hours: number;
  capacity: number;
  teamSignup?: boolean;
  /** Las comidas de quienes vienen al evento. */
  attendeeMeals: readonly MealBase[];
  /** Las comidas de quien hace el evento (oradores, mentoría, jurado, voluntarios, organización). */
  staffMeals: readonly MealBase[];
  /** Las comidas de quien auspicia. */
  sponsorMeals: readonly MealBase[];
  /** Los tipos que la plantilla propone encendidos (además del asistente). */
  on: readonly Slot[];
  /** Quién se lleva cena. */
  dinner: readonly Slot[];
  attendeeNameKey?: string;
  paidNameKey?: string;
}

function build(recipe: Recipe): TemplateSpec {
  const days = recipe.days ?? 1;
  const attendeeMeals = mealKeys(days, recipe.attendeeMeals);
  const staffMeals = mealKeys(days, recipe.staffMeals);
  const sponsorMeals = mealKeys(days, recipe.sponsorMeals);
  // La cena de quien la lleva se suma a sus comidas si no estaba (un meetup no da cena a nadie más).
  const dinnerOf = (slot: Slot, meals: string[]): string[] => {
    if (!recipe.dinner.includes(slot)) return meals;
    const dinners = mealKeys(days, ["dinner"]).filter((k) => !meals.includes(k));
    return [...meals, ...dinners];
  };
  const slots: Record<Slot, SlotSpec> = {
    attendee: { included: true, benefits: [...attendeeMeals, "sponsorCoffee"], nameKey: recipe.attendeeNameKey },
    attendeePaid: { included: false, benefits: [...attendeeMeals, "sponsorCoffee", "merch"], nameKey: recipe.paidNameKey ?? "kit.entrada.conPolera" },
    speaker: { included: recipe.on.includes("speaker"), benefits: [...dinnerOf("speaker", staffMeals), "merch"] },
    mentor: { included: recipe.on.includes("mentor"), benefits: dinnerOf("mentor", staffMeals) },
    judge: { included: recipe.on.includes("judge"), benefits: dinnerOf("judge", staffMeals) },
    volunteer: { included: recipe.on.includes("volunteer"), benefits: [...dinnerOf("volunteer", staffMeals), "staffMerch"] },
    organizer: { included: recipe.on.includes("organizer"), benefits: [...dinnerOf("organizer", staffMeals), "staffMerch"] },
    sponsor: { included: recipe.on.includes("sponsor"), benefits: [...sponsorMeals, "sponsorCoffee"] },
  };
  return {
    id: recipe.id,
    nameKey: `kit.plantilla.${recipe.id}.nombre`,
    descriptionKey: `kit.plantilla.${recipe.id}.descripcion`,
    days,
    hours: recipe.hours,
    capacity: recipe.capacity,
    teamSignup: recipe.teamSignup ?? false,
    // Las comidas van todas, por día y franja, aunque la plantilla no las proponga: un meetup puede dar desayuno.
    benefitOrder: [...mealKeys(days, MEAL_BASES), "merch", "staffMerch", "sponsorCoffee", "prize"],
    slots,
  };
}

export const TEMPLATES: Record<TemplateId, TemplateSpec> = {
  devfest: build({
    id: "devfest",
    hours: 9,
    capacity: 300,
    attendeeMeals: ["lunch", "snack"],
    staffMeals: ["lunch", "snack"],
    sponsorMeals: ["lunch", "snack"],
    on: ["speaker", "mentor", "volunteer", "organizer", "sponsor"],
    dinner: ["speaker", "mentor", "organizer"],
  }),
  "build-with-ai": build({
    id: "build-with-ai",
    hours: 8,
    capacity: 150,
    attendeeMeals: ["lunch", "snack"],
    staffMeals: ["lunch", "snack"],
    sponsorMeals: ["lunch", "snack"],
    on: ["speaker", "mentor", "volunteer", "organizer", "sponsor"],
    dinner: ["mentor", "organizer"],
  }),
  iwd: build({
    id: "iwd",
    hours: 7,
    capacity: 120,
    attendeeMeals: ["lunch", "snack"],
    staffMeals: ["lunch", "snack"],
    sponsorMeals: ["lunch", "snack"],
    on: ["speaker", "mentor", "volunteer", "organizer", "sponsor"],
    dinner: ["speaker", "mentor", "organizer"],
  }),
  hackaton: build({
    id: "hackaton",
    days: 2,
    hours: 6,
    capacity: 200,
    teamSignup: true,
    // Cada comida de cada día es un canje distinto: el panel muestra cuántas se canjearon en cada franja.
    attendeeMeals: ["breakfast", "lunch", "snack", "dinner"],
    staffMeals: ["breakfast", "lunch", "snack", "dinner"],
    sponsorMeals: ["lunch"],
    on: ["mentor", "judge", "volunteer", "organizer", "sponsor"],
    dinner: [],
    attendeeNameKey: "kit.tipo.participante",
    paidNameKey: "kit.entrada.participanteConPolera",
  }),
  meetup: build({
    id: "meetup",
    hours: 3,
    capacity: 60,
    attendeeMeals: ["snack"],
    staffMeals: ["snack"],
    sponsorMeals: ["snack"],
    on: ["speaker", "volunteer", "organizer", "sponsor"],
    dinner: [],
  }),
  taller: build({
    id: "taller",
    hours: 4,
    capacity: 40,
    attendeeMeals: ["snack"],
    staffMeals: ["snack"],
    sponsorMeals: ["snack"],
    on: ["speaker", "mentor", "volunteer", "organizer", "sponsor"],
    dinner: [],
    paidNameKey: "kit.entrada.conKit",
  }),
};

export function getTemplate(id: string | null | undefined): TemplateSpec | null {
  return isTemplateId(id) ? TEMPLATES[id] : null;
}

/** El nombre de cada lugar de credencial de la plantilla: "Participante" en la hackatón, el tipo en los demás. */
export function slotName(spec: TemplateSpec, slot: Slot, lang: Lang): string {
  const own = spec.slots[slot].nameKey;
  return own ? translate(lang, own) : translate(lang, `kit.tipo.${SLOT_KIND[slot]}`);
}

/**
 * Los puestos del escáner que la plantilla arma, con su lugar: la puerta, uno por cada beneficio de las credenciales
 * encendidas y, si hay sorteo, el de los premios.
 */
export function templateStations(spec: TemplateSpec, lang: Lang, raffle = true): Array<{ name: string; place: string | null }> {
  const keys = new Set<string>();
  for (const slot of SLOTS) if (spec.slots[slot].included) for (const key of spec.slots[slot].benefits) keys.add(key);
  if (raffle) keys.add("prize");
  const stations: Array<{ name: string; place: string | null }> = [{ name: translate(lang, "kit.puesto.puerta"), place: null }];
  for (const key of spec.benefitOrder) {
    if (!keys.has(key)) continue;
    const def = benefitDef(key, lang, spec.id);
    if (def) stations.push({ name: def.name, place: def.place });
  }
  return stations;
}
