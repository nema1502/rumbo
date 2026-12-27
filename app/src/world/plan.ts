// El plan de un evento: el que propone una plantilla con un solo toque, y cómo va y vuelve entre la isla y el borrador que
// Rumbo ya guardaba (server/kit/borrador.ts). La regla es una sola: lo que se ve en la isla es lo que se guarda.
// No usa nada del navegador ni del servidor: corre en los dos, y se prueba solo (tests/mundo-plan.test.mjs).
import type { T } from "../i18n/index.ts";
import { EVENT_TEXT_MAX, SLOTS, TEMPLATES, type Slot, type TemplateId } from "../lib/plantillas.ts";
import { DEFAULT_TIME_ZONE } from "../lib/zona.ts";
import type { DraftSlotView, DraftView } from "../server/kit/borrador.ts";
import type { NewEventFromTemplate } from "../server/kit/plantillas.ts";
import { crewOf, givenTo, hasPlace, itemOf, placeOf, readCredentials, type Credential } from "./credentials.ts";
import { DEFAULT_OPTIONS, amountsFor, suggestedAmount } from "./places.ts";
import { TEMPLATE_WORLDS, defaultLook, nameKeys, type Weekday } from "./templates.ts";
import { PLACE_IDS, type BallotTopic, type OptionalPlaceId, type PlaceOptions, type WorldLook, type WorldPlan } from "./types.ts";

// ---------- Lo que propone una plantilla ----------

export interface Proposal {
  t: T;
  city: string;
  /** La zona de esa ciudad. */
  timezone?: string;
  organizer: string;
  /** Hoy: desde acá se cuentan las fechas que se proponen. */
  today: Date;
  /** Los lugares que este servidor no puede cumplir (no todos tienen votaciones o auspicios): la isla nace sin ellos. */
  without?: readonly OptionalPlaceId[];
}

/** Con un toque, el evento entero: todo elegido y listo para publicar. */
export function proposePlan(template: TemplateId, { t, city, timezone = DEFAULT_TIME_ZONE, organizer, today, without = [] }: Proposal): WorldPlan {
  const { capacity } = TEMPLATES[template];
  const { places, weekday, hour } = TEMPLATE_WORLDS[template];
  const [date] = suggestedDates(weekday, today);
  return {
    template,
    name: suggestedName(t, template, city),
    startsAtLocal: `${date}T${String(hour).padStart(2, "0")}:00`,
    timezone,
    city,
    venue: "",
    organizer,
    capacity,
    places: places.filter((id) => !without.includes(id)),
    options: defaultOptions(template, capacity),
    look: defaultLook(template),
  };
}

/** El nombre que propone el dado en su tiro `turn`: el primero lleva la ciudad, y después del tercero vuelve a empezar. */
export function suggestedName(t: T, template: TemplateId, city: string, turn = 0): string {
  const keys = nameKeys(template);
  return t(keys[turn % keys.length], { ciudad: city }).trim().slice(0, EVENT_TEXT_MAX);
}

const DAY_MS = 24 * 3600 * 1000;
/** Con cuánta anticipación se propone la primera fecha: lo que lleva avisarle a una comunidad. */
const LEAD_DAYS = 14;

/** Tres fechas para elegir ("2027-01-16"): el mismo día de la semana, tres semanas seguidas. */
export function suggestedDates(weekday: Weekday, today: Date): string[] {
  const earliest = new Date(today.getTime() + LEAD_DAYS * DAY_MS);
  const wait = (weekday - earliest.getUTCDay() + 7) % 7;
  return [0, 7, 14].map((later) => new Date(earliest.getTime() + (wait + later) * DAY_MS).toISOString().slice(0, 10));
}

/** La próxima fecha que cae en el mismo día de la semana y a la misma hora: para un borrador que se retoma cuando su día ya pasó. */
export function nextDateLike(startsAtLocal: string, today: Date): string {
  const weekday = new Date(`${startsAtLocal.slice(0, 10)}T00:00Z`).getUTCDay() as Weekday;
  return `${suggestedDates(weekday, today)[0]}${startsAtLocal.slice(10)}`;
}

/**
 * Lo que viene elegido en cada lugar, esté puesto o no: quien lo suma después lo encuentra como conviene en ese evento.
 * Sin plantilla (un evento armado a mano), lo de todos.
 */
export function defaultOptions(template: TemplateId | null, capacity: number): PlaceOptions {
  const fitted = { ...DEFAULT_OPTIONS, fountain: { perPerson: suggestedAmount(capacity) } };
  if (!template) return { ...fitted, shirts: { for: "everyone", count: capacity } };
  const { slots } = TEMPLATES[template];
  const { food, roles } = readCredentials(SLOTS.map((slot) => ({ slot, ...slots[slot] })));
  const { options, shirtsFor } = TEMPLATE_WORLDS[template];
  return { ...fitted, ...options, food, stage: { roles }, shirts: { for: shirtsFor, count: capacity } };
}

/** Cambia el cupo y lo que depende de él: el auspicio sigue en el tope y, si había una polera por persona, la sigue habiendo. */
export function withCapacity(plan: WorldPlan, capacity: number): WorldPlan {
  const { shirts, fountain } = plan.options;
  const count = shirts.count === plan.capacity ? capacity : shirts.count;
  const perPerson = nearestAmount(fountain.perPerson, capacity);
  return { ...plan, capacity, options: { ...plan.options, shirts: { ...shirts, count }, fountain: { perPerson } } };
}

/** De los montos que se ofrecen con ese cupo, el más parecido al que se había elegido. */
function nearestAmount(perPerson: number, capacity: number): number {
  const distance = (amount: number) => Math.abs(amount - perPerson);
  return amountsFor(capacity).reduce((best, amount) => (distance(amount) < distance(best) ? amount : best));
}

/** La hora a la que empieza, de 0 a 24: mueve la luz de la isla. */
export function hourOf({ startsAtLocal }: Pick<WorldPlan, "startsAtLocal">): number {
  return Number(startsAtLocal.slice(11, 13)) + Number(startsAtLocal.slice(14, 16)) / 60;
}

// ---------- De la isla a lo que se guarda ----------

type NewEventInput = Pick<NewEventFromTemplate, "template" | "name" | "startsAtLocal" | "timezone" | "place" | "venue" | "organizerName" | "capacity">;

/** Lo que pide crear el evento (createEventFromTemplate). El idioma y las cuentas los pone el servidor. */
export function newEventInput({ template, name, startsAtLocal, timezone, city, venue, organizer, capacity }: WorldPlan): NewEventInput {
  return { template, name, startsAtLocal, timezone, place: city, venue: venue || null, organizerName: organizer, capacity };
}

/** Lo que se elige en la isla y el borrador no guarda: va en event_worlds. En null, ese lugar no está puesto. */
export interface WorldExtras {
  look: WorldLook;
  booths: number | null;
  topic: BallotTopic | null;
  perPerson: number | null;
}

export function extrasOf(plan: WorldPlan): WorldExtras {
  const { booths, vote, fountain } = plan.options;
  return {
    look: plan.look,
    booths: hasPlace(plan, "booths") ? booths.count : null,
    topic: hasPlace(plan, "vote") ? vote.topic : null,
    perPerson: hasPlace(plan, "fountain") ? fountain.perPerson : null,
  };
}

/**
 * El formulario de /admin/<evento>/armar lleno con lo que se ve en la isla, para guardarlo como siempre (saveDraftForm).
 * `before` es la isla como se abrió (planFromDraft). Lo que nadie cambió en ella queda como estaba, aunque en "Todos los
 * detalles" se haya afinado más de lo que la isla muestra: que el jurado no almuerce, por ejemplo. Sin `before`, el evento
 * se acaba de crear y todo sale de la isla.
 */
export function draftForm(plan: WorldPlan, draft: DraftView, before?: WorldPlan): FormData {
  const form = new FormData();
  // Como en cualquier formulario, una casilla apagada no se manda.
  const tick = (box: string) => form.set(box, "on");

  const crew: readonly Slot[] = crewOf(plan);
  for (const credential of draft.slots) {
    const { slot, name, price, included } = credential;
    form.set(`nombre.${slot}`, name);
    if (slot === "attendeePaid") form.set(`precio.${slot}`, String(price));
    // La entrada paga no está en la isla: se prende y se apaga en los detalles.
    const goes = slot === "attendee" || (slot === "attendeePaid" ? included : crew.includes(slot));
    if (!goes) continue;
    tick(`tipo.${slot}`);
    for (const key of benefitsOf(credential, draft, plan, before)) tick(`trae.${slot}.${key}`);
  }

  const stock = shownStock(plan);
  const opened = before ? shownStock(before) : {};
  for (const benefit of draft.benefits) {
    const { key } = benefit;
    form.set(`bnombre.${key}`, benefit.name);
    form.set(`blugar.${key}`, benefit.place);
    // El número que nadie movió queda como estaba: si en los detalles no tenía tope, la isla mostraba uno de propuesta.
    const moved = key in stock && stock[key] !== opened[key];
    form.set(`bstock.${key}`, String((moved ? stock[key] : benefit.stock) ?? ""));
  }

  if (hasPlace(plan, "raffle")) tick("sorteo");
  if (hasPlace(plan, "teams")) tick("equipos");
  if (hasPlace(plan, "fountain")) tick("auspicio");
  form.set("termina", endOf(plan, draft, before));
  return form;
}

/** Los beneficios con los que queda una credencial: los que le da la isla o, donde la isla no cambió, los que ya tenía. */
function benefitsOf(credential: DraftSlotView, draft: DraftView, plan: WorldPlan, before: WorldPlan | undefined): string[] {
  const now = givenTo(credential.slot, plan);
  // La que recién se suma no tiene nada suyo que cuidar.
  const then = before && credential.included ? givenTo(credential.slot, before) : null;
  return draft.template.benefitOrder.filter((key) => {
    const item = itemOf(key);
    const place = placeOf(item);
    if (!place || !hasPlace(plan, place)) return false;
    const untouched = then !== null && then.has(item) === now.has(item);
    return untouched ? credential.benefits.includes(key) : now.has(item);
  });
}

/** Cuántos hay, por beneficio, en los lugares que están: el número que la isla muestra. El de las poleras de quienes ayudan no lo muestra. */
function shownStock(plan: WorldPlan): Record<string, number | null> {
  const { coffee, shirts, raffle } = plan.options;
  return {
    ...(hasPlace(plan, "coffee") ? { sponsorCoffee: coffee.cap } : {}),
    ...(hasPlace(plan, "shirts") && shirts.for === "everyone" ? { merch: shirts.count } : {}),
    ...(hasPlace(plan, "raffle") ? { prize: raffle.prizes } : {}),
  };
}

/** Un "AAAA-MM-DDTHH:mm" como número, para sumar y restar sin que importe la zona horaria. */
const toMs = (local: string): number => Date.parse(`${local}Z`);

/** Cuándo termina. Si se corrió el inicio, el final se corre lo mismo: cambiar la fecha no cambia cuánto dura. */
export function endOf(plan: WorldPlan, draft: DraftView, before = plan): string {
  if (!draft.endsAtLocal || plan.startsAtLocal === before.startsAtLocal) return draft.endsAtLocal;
  const shift = toMs(plan.startsAtLocal) - toMs(before.startsAtLocal);
  return new Date(toMs(draft.endsAtLocal) + shift).toISOString().slice(0, 16);
}

// ---------- De lo guardado a la isla ----------

/** Lo que hay guardado en los lugares de un evento, sea un borrador o uno ya publicado (server/world/event-world.ts). */
export interface SavedPlaces {
  template: TemplateId | null;
  capacity: number;
  credentials: readonly Credential[];
  /** Cuántos hay de un beneficio, o null si no hay tope. */
  stockOf(benefitKey: string): number | null;
  raffle: boolean;
  teams: boolean;
  fountain: boolean;
  vote: boolean;
  /** Cuántos stands, o null si no hay. */
  booths: number | null;
  /** Lo que se había elegido, o null si nadie lo eligió. */
  topic: BallotTopic | null;
  perPerson: number | null;
}

/** Los lugares que se ven, y lo elegido en cada uno. En el que no está, lo que se propone si alguien lo suma. */
export function shownPlaces(saved: SavedPlaces): Pick<WorldPlan, "places" | "options"> {
  const { capacity, stockOf } = saved;
  const defaults = defaultOptions(saved.template, capacity);
  const { places, food, shirtsFor, roles } = readCredentials(saved.credentials);
  const isPlaced: Record<OptionalPlaceId, boolean> = {
    food: places.has("food"),
    coffee: places.has("coffee"),
    shirts: places.has("shirts"),
    booths: saved.booths !== null,
    raffle: saved.raffle,
    stage: roles.length > 0,
    vote: saved.vote,
    teams: saved.teams,
    fountain: saved.fountain,
  };
  return {
    places: PLACE_IDS.filter((id) => id !== "gate").filter((id) => isPlaced[id]),
    options: {
      food: isPlaced.food ? food : defaults.food,
      coffee: { cap: stockOf("sponsorCoffee") },
      shirts: { for: isPlaced.shirts ? shirtsFor : defaults.shirts.for, count: stockOf("merch") ?? defaults.shirts.count },
      booths: { count: saved.booths ?? defaults.booths.count },
      raffle: { prizes: stockOf("prize") ?? defaults.raffle.prizes },
      stage: { roles: isPlaced.stage ? roles : defaults.stage.roles },
      vote: { topic: saved.topic ?? defaults.vote.topic },
      fountain: { perPerson: nearestAmount(saved.perPerson ?? defaults.fountain.perPerson, capacity) },
    },
  };
}

/** El evento como está en la base, con la hora de su lugar (isoToLocal). */
export interface SavedEvent {
  name: string;
  startsAtLocal: string;
  timezone: string;
  place: string;
  venue: string | null;
  organizerName: string;
  capacity: number | null;
}

/** Un borrador guardado, abierto otra vez como isla. Sin `extras` (se armó antes de que hubiera islas), se ve como su plantilla. */
export function planFromDraft(event: SavedEvent, draft: DraftView, extras: WorldExtras | null): WorldPlan {
  const template = draft.template.id;
  const capacity = event.capacity ?? draft.template.capacity;
  const topic = extras?.topic ?? null;
  return {
    template,
    name: event.name,
    startsAtLocal: event.startsAtLocal,
    timezone: event.timezone,
    city: event.place,
    venue: event.venue ?? "",
    organizer: event.organizerName,
    capacity,
    ...shownPlaces({
      template,
      capacity,
      credentials: draft.slots,
      stockOf: (key) => draft.benefits.find((benefit) => benefit.key === key)?.stock ?? null,
      raffle: draft.raffle,
      teams: draft.teamSignup,
      fountain: draft.sponsorPays?.chosen ?? false,
      vote: topic !== null,
      booths: extras?.booths ?? null,
      topic,
      perPerson: extras?.perPerson ?? null,
    }),
    look: extras?.look ?? defaultLook(template),
  };
}
