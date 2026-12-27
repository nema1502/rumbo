// El borrador de un evento que salió de una plantilla: lo que se puede editar antes de publicar (qué tipos de
// credencial hay, cuánto cuesta la entrada paga, qué trae cada tipo, cómo se llama cada beneficio, dónde se
// canjea y cuántos hay) y cómo se guarda. Guardar deja la base igual a lo que dice el formulario: crea lo que
// falta, cambia lo que cambió y borra lo que se apagó. Los números de canje de cada tipo (0, 1, 2...) se
// asignan por orden, que es como los pide el contrato de cada entrada.
import { createHash } from "node:crypto";
import { translate, type Lang } from "../../i18n/index.ts";
import { isPublicKind } from "../../lib/credential-kinds.ts";
import { stationCodesExpireAt } from "../../lib/station-code.ts";
import { chooseGate, forgetGateContract, getEventGate, presenceOffered, unchooseGate, type EventGate } from "../presencia/tablas.ts";
import type { Benefit, EventRecord, Repo, TicketType } from "../repo.ts";
import { MAX_DISCARDED, countDiscardedContracts } from "./contratos-del-evento.ts";
import {
  DEFAULT_PAID_PRICE,
  SLOTS,
  SLOT_KIND,
  benefitDef,
  getTemplate,
  localToIso,
  slotName,
  type Slot,
  type TemplateSpec,
} from "./plantillas.ts";

export interface DraftSlotInput {
  included: boolean;
  name: string;
  /** Solo cuenta en la entrada paga. */
  price: number;
  /** Las claves de los beneficios que trae. */
  benefits: string[];
}

export interface DraftBenefitInput {
  name: string;
  place: string;
  /** Cuántos hay, o null si no hay tope. */
  stock: number | null;
}

export interface DraftInput {
  teamSignup: boolean;
  /** Si hay sorteo: sin él, el evento no tiene premio y nadie queda "En el sorteo". */
  raffle: boolean;
  slots: Partial<Record<Slot, DraftSlotInput>>;
  benefits: Record<string, DraftBenefitInput>;
  /** Si un auspicio va a poder pagar por cada persona que venga (presencia/). Si falta, queda como está. */
  sponsorPays?: boolean;
  /** Cuándo termina ("2026-11-28T18:00", en la zona del evento). Si falta, el final queda como está. */
  endsAtLocal?: string;
}

export type DraftErrorCode = "published" | "template" | "price" | "stock" | "name" | "preparadas" | "ends" | "endsTooLate";

export class DraftError extends Error {
  readonly code: DraftErrorCode;
  readonly slot: Slot | null;
  constructor(code: DraftErrorCode, slot: Slot | null = null) {
    super(`Borrador inválido: ${code}${slot ? ` (${slot})` : ""}`);
    this.name = "DraftError";
    this.code = code;
    this.slot = slot;
  }
}

export const NAME_MAX = 60;
export const PRICE_MAX = 1000;
export const STOCK_MAX = 100_000;
/** Lo más lejos del inicio que puede terminar un evento. */
export const MAX_DURATION_MS = 7 * 24 * 3600 * 1000;

/** Un instante como lo muestra un campo datetime-local en la zona del evento: "2026-11-28T18:00". */
export function isoToLocal(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** El final elegido, como instante ISO: después del inicio y a no más de una semana. */
export function checkEnd(event: EventRecord, local: string, unchangedEnd?: string | null): string {
  const endsAt = unchangedEnd ?? localToIso(local, event.timezone);
  if (!endsAt) throw new DraftError("ends");
  const end = Date.parse(endsAt);
  const start = Date.parse(event.startsAt);
  // Date.parse puede convertir una fecha imposible, como el 30 de febrero, en otra válida.
  if (!Number.isFinite(end) || isoToLocal(endsAt, event.timezone) !== local.trim() || end <= start) throw new DraftError("ends");
  if (end - start > MAX_DURATION_MS) throw new DraftError("endsTooLate");
  return endsAt;
}

/** Lo que la plantilla propone, listo para guardar. */
export function defaultDraft(spec: TemplateSpec, lang: Lang): DraftInput {
  const slots: Partial<Record<Slot, DraftSlotInput>> = {};
  for (const slot of SLOTS) {
    const s = spec.slots[slot];
    slots[slot] = { included: s.included, name: slotName(spec, slot, lang), price: slot === "attendeePaid" ? DEFAULT_PAID_PRICE : 0, benefits: [...s.benefits] };
  }
  const benefits: Record<string, DraftBenefitInput> = {};
  for (const key of spec.benefitOrder) {
    const def = benefitDef(key, lang, spec.id);
    if (def) benefits[key] = { name: def.name, place: def.place, stock: null };
  }
  return { teamSignup: spec.teamSignup, raffle: true, slots, benefits };
}

export function cleanText(text: string | undefined, fallback: string): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  return clean || fallback;
}

/**
 * Deja la base como dice el borrador. Solo un evento sin publicar, de una plantilla. La entrada del asistente
 * gratis siempre está y siempre es gratis; los demás tipos de credencial no se cobran.
 */
export async function saveDraft(repo: Repo, event: EventRecord, input: DraftInput, lang: Lang): Promise<void> {
  if (event.published) throw new DraftError("published");
  const spec = getTemplate(event.template);
  if (!spec) throw new DraftError("template");
  const defaults = defaultDraft(spec, lang);
  // El final se revisa antes de escribir nada.
  const endsAt = input.endsAtLocal ? checkEnd(event, input.endsAtLocal) : null;

  // Los tipos de credencial que quedan, en el orden de la plantilla.
  const wanted: Array<{ slot: Slot; name: string; price: number; benefits: string[] }> = [];
  for (const slot of SLOTS) {
    const given = input.slots[slot];
    const fallback = defaults.slots[slot] as DraftSlotInput;
    const included = slot === "attendee" ? true : Boolean(given?.included);
    if (!included) continue;
    const name = cleanText(given?.name, fallback.name);
    let price = 0;
    if (slot === "attendeePaid") {
      price = Number(given?.price ?? fallback.price);
      if (!Number.isFinite(price) || price <= 0 || price > PRICE_MAX) throw new DraftError("price", slot);
      price = Math.round(price * 100) / 100;
    }
    const chosen = new Set(given?.benefits ?? (slot === "attendee" ? fallback.benefits : []));
    // En el orden de la plantilla, sin el premio (que se otorga después, por el sorteo) ni claves que no existen.
    const benefits = spec.benefitOrder.filter((key) => key !== "prize" && chosen.has(key));
    wanted.push({ slot, name, price, benefits });
  }

  // La puerta de dos firmas queda fija en el contrato de cada credencial de asistente: elegirla con alguna ya preparada
  // es como cambiarle el precio. Sin la opción a la vista no se elige, diga lo que diga el formulario.
  const gate = await getEventGate(event.id);
  const choosing = input.sponsorPays === true && !gate && presenceOffered();
  // Lo mismo si el evento cambió de fecha: la puerta que ya se creó deja de contar cuando le dijeron al nacer.
  const outdated = gate !== null && closesAnotherDay(gate, { startsAt: event.startsAt, endsAt: endsAt ?? event.endsAt });
  const losesContract = (type: TicketType) => (choosing || outdated) && isPublicKind(type.credentialKind);

  // Un publicar que quedó a medias pudo preparar algunas credenciales (cada una con su contrato, con el precio y los
  // canjes fijos). Cambiarles eso, o apagarlas, deja su contrato sin usar y el paso siguiente crea otro: después de
  // MAX_DISCARDED, lo ya preparado queda como está hasta publicar.
  let discarding = 0;
  for (const type of await repo.listTicketTypes(event.id)) {
    if (!type.templateSlot || !type.contractId) continue;
    const w = wanted.find((x) => x.slot === type.templateSlot);
    const benefitCount = w ? w.benefits.filter((key) => benefitDef(key, lang, spec.id)).length : 0;
    if (!w || losesContract(type) || type.priceUsdc !== w.price || (await repo.listTicketTypeBenefits(type.id)).length !== benefitCount) discarding++;
  }
  if (discarding > 0 && (await countDiscardedContracts(event.id)) + discarding > MAX_DISCARDED) throw new DraftError("preparadas");

  // Los beneficios que hacen falta: los que trae algún tipo, y el premio si hay sorteo.
  const needed = new Set<string>(input.raffle ? ["prize"] : []);
  for (const w of wanted) for (const key of w.benefits) needed.add(key);

  const existingBenefits = new Map((await repo.listBenefits(event.id)).filter((b) => b.templateKey).map((b) => [b.templateKey as string, b] as const));
  const benefitByKey = new Map<string, Benefit>();
  for (const [index, key] of spec.benefitOrder.entries()) {
    const current = existingBenefits.get(key);
    if (!needed.has(key)) continue;
    const def = benefitDef(key, lang, spec.id);
    if (!def) continue;
    const given = input.benefits[key];
    const name = cleanText(given?.name, current?.name ?? def.name);
    const place = cleanText(given?.place, current?.station ?? def.place);
    const stock = given ? given.stock : (current?.stock ?? null);
    if (stock !== null && (!Number.isInteger(stock) || stock < 1 || stock > STOCK_MAX)) throw new DraftError("stock");
    if (current) benefitByKey.set(key, await repo.updateBenefit(current.id, { name, station: place, sortOrder: index, stock }));
    else benefitByKey.set(key, await repo.createBenefit({ eventId: event.id, name, kind: def.kind, station: place, sortOrder: index, templateKey: key, stock }));
  }

  // Los tipos de credencial: crear, cambiar o borrar, y volver a numerar lo que trae cada uno.
  const existingTypes = new Map((await repo.listTicketTypes(event.id)).filter((t) => t.templateSlot).map((t) => [t.templateSlot as string, t] as const));
  const keep = new Set<string>();
  for (const [index, w] of wanted.entries()) {
    keep.add(w.slot);
    const current = existingTypes.get(w.slot);
    let type: TicketType;
    // Un publicar que quedó a medias pudo crearle el contrato a este tipo, con el precio fijo: si cambia, ese
    // contrato (todavía sin nadie inscripto: es un borrador) se deja y al publicar se crea otro. Si cambian los
    // canjes se hace lo mismo, aunque un contrato nuevo nace con lugar de sobra (CONTRACT_BENEFIT_SLOTS en
    // publicar.ts): uno preparado antes de eso nació con la cuenta justa, y acá no se sabe cuál es cuál.
    const stale = current?.contractId ? losesContract(current) || current.priceUsdc !== w.price || (await repo.listTicketTypeBenefits(current.id)).length !== w.benefits.filter((key) => benefitByKey.has(key)).length : false;
    if (current) type = await repo.updateTicketType(current.id, { name: w.name, priceUsdc: w.price, sortOrder: index, credentialKind: SLOT_KIND[w.slot], ...(stale ? { contractId: null } : {}) });
    else type = await repo.createTicketType({ eventId: event.id, name: w.name, priceUsdc: w.price, sortOrder: index, credentialKind: SLOT_KIND[w.slot], templateSlot: w.slot });
    await repo.clearTicketTypeBenefits(type.id);
    for (const [chainIndex, key] of w.benefits.entries()) {
      const benefit = benefitByKey.get(key);
      if (benefit) await repo.linkBenefit(type.id, benefit.id, chainIndex);
    }
  }
  for (const [slot, type] of existingTypes) if (!keep.has(slot)) await repo.deleteTicketType(type.id);
  for (const [key, benefit] of existingBenefits) if (!needed.has(key)) await repo.deleteBenefit(benefit.id);

  if (outdated) await forgetGateContract(event.id);
  if (choosing) await chooseGate(event.id);
  // La que ya tenía su contrato no se saca: en el formulario su casilla está apagada, y una casilla apagada no viaja.
  else if (input.sponsorPays === false && gate && !gate.contractId) await unchooseGate(event.id);
  if (event.teamSignup !== input.teamSignup) await repo.updateEvent(event.id, { teamSignup: input.teamSignup });
  if (endsAt && (!event.endsAt || Date.parse(event.endsAt) !== Date.parse(endsAt))) await repo.updateEvent(event.id, { endsAt });
}

/** Si la puerta ya tiene su contrato y ahí quedó otra hora de cierre que la que le toca a estas fechas. */
function closesAnotherDay(gate: EventGate, dates: Pick<EventRecord, "startsAt" | "endsAt">): boolean {
  if (!gate.contractId || !gate.closesAt) return false;
  const toSeconds = (ms: number) => Math.floor(ms / 1000);
  return toSeconds(Date.parse(gate.closesAt)) !== toSeconds(stationCodesExpireAt(dates));
}

// ---------- Lo que muestra la pantalla ----------

export interface DraftSlotView {
  slot: Slot;
  kind: (typeof SLOT_KIND)[Slot];
  included: boolean;
  /** El asistente gratis no se apaga. */
  locked: boolean;
  name: string;
  price: number;
  benefits: string[];
}

export interface DraftBenefitView {
  key: string;
  name: string;
  place: string;
  stock: number | null;
  /** El premio del sorteo no lo trae ninguna credencial: se otorga después. */
  perCredential: boolean;
}

export interface DraftView {
  template: TemplateSpec;
  teamSignup: boolean;
  /** Cuándo termina, para el campo datetime-local ("" si no tiene final). */
  endsAtLocal: string;
  /** Si hay sorteo: si el premio está guardado. */
  raffle: boolean;
  /** El auspicio que paga por persona: si está elegido, y si ya no se puede sacar. Null donde no se ofrece. */
  sponsorPays: { chosen: boolean; fixed: boolean } | null;
  slots: DraftSlotView[];
  benefits: DraftBenefitView[];
}

/** El borrador como está guardado, completo con lo que la plantilla ofrece y todavía está apagado. */
export async function readDraft(repo: Repo, event: EventRecord, lang: Lang): Promise<DraftView | null> {
  const spec = getTemplate(event.template);
  if (!spec) return null;
  const defaults = defaultDraft(spec, lang);
  const [types, benefits] = await Promise.all([repo.listTicketTypes(event.id), repo.listBenefits(event.id)]);
  const typeBySlot = new Map(types.filter((t) => t.templateSlot).map((t) => [t.templateSlot as string, t] as const));
  const benefitByKey = new Map(benefits.filter((b) => b.templateKey).map((b) => [b.templateKey as string, b] as const));

  const slots: DraftSlotView[] = [];
  for (const slot of SLOTS) {
    const fallback = defaults.slots[slot] as DraftSlotInput;
    const type = typeBySlot.get(slot);
    let keys = fallback.benefits;
    if (type) {
      const linked = await repo.listTicketTypeBenefits(type.id);
      keys = linked.map((b) => b.templateKey).filter((k): k is string => Boolean(k));
    }
    slots.push({
      slot,
      kind: SLOT_KIND[slot],
      included: Boolean(type),
      locked: slot === "attendee",
      name: type?.name ?? fallback.name,
      price: type?.priceUsdc ?? fallback.price,
      benefits: keys,
    });
  }
  const benefitViews: DraftBenefitView[] = [];
  for (const key of spec.benefitOrder) {
    const current = benefitByKey.get(key);
    const fallback = defaults.benefits[key];
    if (!fallback) continue;
    benefitViews.push({
      key,
      name: current?.name ?? fallback.name,
      place: current?.station ?? fallback.place,
      stock: current ? current.stock : fallback.stock,
      perCredential: key !== "prize",
    });
  }
  const endsAtLocal = event.endsAt ? isoToLocal(event.endsAt, event.timezone) : "";
  const raffle = benefitByKey.has("prize");
  const gate = await getEventGate(event.id);
  const sponsorPays = gate || presenceOffered() ? { chosen: gate !== null, fixed: Boolean(gate?.contractId) } : null;
  return { template: spec, teamSignup: event.teamSignup, raffle, sponsorPays, endsAtLocal, slots, benefits: benefitViews };
}

/** Lo que se va a entregar con este borrador: los canjes que alguien recibe y, si hay sorteo, el premio. */
export function benefitsInUse(draft: DraftView): DraftBenefitView[] {
  const received = new Set(draft.slots.filter((s) => s.included).flatMap((s) => s.benefits));
  return draft.benefits.filter((b) => (b.perCredential ? received.has(b.key) : draft.raffle));
}

/** Los puestos que va a tener el escáner con este borrador: la puerta y uno por cada cosa que se entrega. */
export function draftStations(draft: DraftView, lang: Lang): Array<{ name: string; place: string | null }> {
  return [{ name: translate(lang, "kit.puesto.puerta"), place: null }, ...benefitsInUse(draft).map(({ name, place }) => ({ name, place }))];
}

/**
 * La huella del borrador: la dirección y todo lo que el formulario edita, tal como está guardado. Va oculta en el
 * formulario y guardar la vuelve a calcular: si no coincide, alguien del equipo guardó en el medio y no se pisa lo
 * suyo. Sale solo de lo guardado, nunca de lo que la plantilla propone para lo que está apagado (eso cambia con el
 * idioma): cambiar el idioma entre abrir el borrador y guardarlo no es un cambio de nadie.
 */
export async function draftVersion(repo: Repo, event: EventRecord): Promise<string> {
  const [types, benefits] = await Promise.all([repo.listTicketTypes(event.id), repo.listBenefits(event.id)]);
  const typeRows = [];
  for (const type of types.filter((t) => t.templateSlot).sort((a, b) => String(a.templateSlot).localeCompare(String(b.templateSlot)))) {
    const linked = await repo.listTicketTypeBenefits(type.id);
    typeRows.push([type.templateSlot, type.name, type.priceUsdc, linked.map((b) => b.templateKey ?? b.id)]);
  }
  const benefitRows = benefits
    .filter((b) => b.templateKey)
    .sort((a, b) => String(a.templateKey).localeCompare(String(b.templateKey)))
    .map((b) => [b.templateKey, b.name, b.station, b.stock]);
  const endsAt = event.endsAt ? Date.parse(event.endsAt) : null;
  const raffle = benefits.some((b) => b.templateKey === "prize");
  const gate = (await getEventGate(event.id)) ? { sponsorPays: true } : {};
  const snapshot = { slug: event.slug, teamSignup: event.teamSignup, raffle, endsAt, types: typeRows, benefits: benefitRows, ...gate };
  return createHash("sha256").update(JSON.stringify(snapshot), "utf8").digest("hex").slice(0, 32);
}

// ---------- El formulario ----------

interface FormLike {
  get(name: string): unknown;
}

const field = (form: FormLike, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

function parseNumber(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : Number.NaN;
}

/**
 * Lee el formulario de /admin/<evento>/armar. Los campos se llaman `tipo.<lugar>` (la casilla de incluir),
 * `nombre.<lugar>`, `precio.<lugar>`, `trae.<lugar>.<beneficio>`, `bnombre.<beneficio>`, `blugar.<beneficio>`,
 * `bstock.<beneficio>`, `equipos`, `sorteo`, `auspicio` y `termina`. Un stock que no es un entero positivo se pasa tal cual (NaN) para que
 * saveDraft lo rechace.
 */
export function parseDraftForm(form: FormLike, spec: TemplateSpec): DraftInput {
  const slots: Partial<Record<Slot, DraftSlotInput>> = {};
  for (const slot of SLOTS) {
    const benefits = spec.benefitOrder.filter((key) => field(form, `trae.${slot}.${key}`) === "on");
    slots[slot] = {
      included: field(form, `tipo.${slot}`) === "on",
      name: field(form, `nombre.${slot}`),
      price: parseNumber(field(form, `precio.${slot}`)) ?? 0,
      benefits,
    };
  }
  const benefits: Record<string, DraftBenefitInput> = {};
  for (const key of spec.benefitOrder) {
    if (form.get(`bnombre.${key}`) === null) continue;
    benefits[key] = { name: field(form, `bnombre.${key}`), place: field(form, `blugar.${key}`), stock: parseNumber(field(form, `bstock.${key}`)) };
  }
  const endsAtLocal = field(form, "termina").trim();
  return { teamSignup: field(form, "equipos") === "on", raffle: field(form, "sorteo") === "on", sponsorPays: field(form, "auspicio") === "on", slots, benefits, ...(endsAtLocal ? { endsAtLocal } : {}) };
}
