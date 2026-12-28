// Crear un evento desde una plantilla. Las plantillas están en lib/plantillas.ts, y el servidor las importa desde acá.
// Todo es solo una propuesta: el evento nace como borrador y se edita en /admin/<evento>/armar (borrador.ts).
import { randomBytes } from "node:crypto";
import { translate, type Lang } from "../../i18n/index.ts";
import { isRealIsoDate } from "../../lib/fecha-iso.ts";
import { DEFAULT_TIME_ZONE } from "../../lib/zona.ts";
import { EVENT_TEXT_MAX, TEMPLATES, isMealKey, type TemplateId } from "../../lib/plantillas.ts";
import type { Benefit, EventRecord, Repo } from "../repo.ts";
import { defaultDraft, saveDraft } from "./borrador.ts";
import { SLUG_MIN, isReservedSlug, isSlugTaken } from "./direccion.ts";

export * from "../../lib/plantillas.ts";

/**
 * Si un beneficio es comida. Ahí, y solo ahí, el escáner de su mesa recibe la dieta de cada persona. Lo dice el
 * tipo "lunch" o la clave de comida que le puso la plantilla: el desayuno, el refrigerio y la cena son de tipo
 * "other", igual que el café del auspiciante o una taza, que no son comida y no tienen por qué saber la dieta.
 */
export function isFoodBenefit(benefit: Pick<Benefit, "kind" | "templateKey"> | null | undefined): boolean {
  if (!benefit) return false;
  return benefit.kind === "lunch" || isMealKey(benefit.templateKey);
}

// ---------- La hora ----------

/** La diferencia entre la hora de pared de una zona y UTC en ese momento, en minutos ("-04:00" es -240). */
function offsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** "2026-11-28T09:00" en una zona horaria, como instante ISO con su desfase ("2026-11-28T09:00:00-04:00"). */
export function localToIso(local: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi));
  if (Number.isNaN(guess.getTime())) return null;
  // Se corrige una vez con el desfase de la zona en ese día (sirve aunque la zona cambie de hora).
  const offset = offsetMinutes(timeZone, new Date(guess.getTime() - offsetMinutes(timeZone, guess) * 60000));
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** El sábado siguiente, a las nueve de la mañana, al menos dos semanas adelante: lo que se propone en el formulario. */
export function suggestedStart(from: Date = new Date()): string {
  const date = new Date(from.getTime() + 14 * 24 * 3600 * 1000);
  date.setUTCDate(date.getUTCDate() + ((6 - date.getUTCDay() + 7) % 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T09:00`;
}

// ---------- Crear el evento ----------

export interface NewEventFromTemplate {
  template: TemplateId;
  lang: Lang;
  /** Si falta, el de la plantilla. */
  name?: string;
  /** "2026-11-28T09:00", en la zona horaria del evento. */
  startsAtLocal: string;
  place: string;
  venue?: string | null;
  organizerName: string;
  capacity?: number | null;
  timezone?: string;
  /** La cuenta de quien organiza, a donde van los pagos. En la red de prueba, la del despliegue. */
  organizerAccount?: string | null;
  /** La cuenta de organizador que lo crea (src/server/organizador.ts), si entró con la suya; el MCP y la clave de la casa no la tienen. */
  organizerId?: string | null;
}

export type TemplateError = "name" | "place" | "venue" | "organizer" | "date" | "capacity";

export class TemplateInputError extends Error {
  readonly field: TemplateError;
  constructor(field: TemplateError) {
    super(`Dato inválido: ${field}`);
    this.name = "TemplateInputError";
    this.field = field;
  }
}

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

async function uniqueSlug(repo: Repo, base: string): Promise<string> {
  // Un nombre corto ("AI") o que es una ruta de la app ("Nuevo") lleva el sufijo: /admin/nuevo es crear un evento.
  const root = !base ? "mi-evento" : base.length >= SLUG_MIN && !isReservedSlug(base) ? base : `${base}-evento`;
  let slug = root;
  for (let n = 2; await isSlugTaken(repo, slug); n++) slug = `${root}-${n}`;
  return slug;
}

/** Cuántas veces se prueba otro slug si dos creaciones a la vez eligieron el mismo. */
const SLUG_TRIES = 4;

export const MAX_CAPACITY = 1000;

/**
 * Crea el evento de la plantilla como borrador: el evento, sus tipos de credencial, sus beneficios y lo que
 * trae cada tipo. Todavía no tiene contratos ni se ve en la página pública (eso lo hace publicar, publicar.ts).
 */
export async function createEventFromTemplate(repo: Repo, input: NewEventFromTemplate, { countsInMetrics = true } = {}): Promise<EventRecord> {
  const checked = checkTemplateInput(input);
  const { spec, lang, name } = checked;
  // uniqueSlug mira y después se escribe: dos creaciones a la vez con el mismo nombre eligen el mismo slug y la
  // segunda choca con la restricción única. Esa no entra (createEventIfSlugFree) y vuelve a probar con un sufijo al
  // azar: nunca termina en un error.
  for (let attempt = 0; ; attempt++) {
    const base = attempt === 0 ? slugify(name) : `${slugify(name).slice(0, 34) || "evento"}-${randomBytes(3).toString("hex")}`;
    const event = await repo.createEventIfSlugFree({
      slug: await uniqueSlug(repo, base),
      name,
      description: translate(lang, spec.descriptionKey),
      startsAt: checked.startsAt,
      endsAt: checked.endsAt,
      timezone: checked.timezone,
      place: checked.place,
      venue: checked.venue,
      organizerName: checked.organizerName,
      organizerAccount: input.organizerAccount ?? null,
      organizerId: input.organizerId ?? null,
      capacity: checked.capacity,
      template: spec.id,
      published: false,
      teamSignup: spec.teamSignup,
      countsInMetrics,
    });
    if (!event) {
      if (attempt + 1 < SLUG_TRIES) continue;
      throw new Error(`No quedó un slug libre para ${name} en ${SLUG_TRIES} vueltas`);
    }
    await saveDraft(repo, event, defaultDraft(spec, lang), lang);
    return event;
  }
}

/**
 * Revisa los datos de la plantilla sin escribir nada y los devuelve limpios, o tira TemplateInputError con el campo
 * que está mal. Crear con la cuenta lo llama antes de gastar un turno de su tope.
 */
export function checkTemplateInput(input: NewEventFromTemplate) {
  const spec = TEMPLATES[input.template];
  const lang = input.lang;
  const timezone = input.timezone ?? DEFAULT_TIME_ZONE;
  const { name, place } = checkEventBasics(input.name?.trim() || translate(lang, spec.nameKey), input.place);
  const venue = cleanText(input.venue ?? "");
  if (venue.length > EVENT_TEXT_MAX) throw new TemplateInputError("venue");
  const organizerName = cleanText(input.organizerName);
  if (!VISIBLE.test(organizerName) || organizerName.length > EVENT_TEXT_MAX) throw new TemplateInputError("organizer");
  const startsAt = localToIso(input.startsAtLocal, timezone);
  // Un 31 de febrero tiene la forma de una fecha, pero Postgres no lo guarda.
  if (!startsAt || !isRealIsoDate(startsAt)) throw new TemplateInputError("date");
  const capacity = input.capacity ?? spec.capacity;
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > MAX_CAPACITY) throw new TemplateInputError("capacity");

  // La hora de fin: los días que dura la plantilla, y las horas del último.
  const endLocal = addHours(input.startsAtLocal, (spec.days - 1) * 24 + spec.hours);
  const endsAt = localToIso(endLocal, timezone);
  return { spec, lang, timezone, name, place, venue: venue || null, organizerName, startsAt, endsAt, capacity };
}

/** Lo que no se ve y deja un texto en blanco o partido en renglones. El que une dos emojis en uno se queda. */
const UNSEEN = /[\p{Cc}\p{Zl}\p{Zp}\u00ad\u061c\u115f\u1160\u180e\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u2800\u3164\ufeff\uffa0]/gu;
/** Una letra, un número o un emoji: con menos que eso no hay nada para leer. */
const VISIBLE = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;

/** Un renglón solo, sin nada invisible y con los espacios juntos. */
export const cleanText = (raw: string): string => raw.replace(UNSEEN, " ").replace(/\s+/g, " ").trim();

/** Datos comunes a la creación con plantilla y a la edición desde el panel. */
export function checkEventBasics(rawName: string, rawPlace: string) {
  const name = cleanText(rawName);
  if (name.length < 3 || name.length > EVENT_TEXT_MAX || !VISIBLE.test(name)) throw new TemplateInputError("name");
  const place = cleanText(rawPlace);
  if (place.length > EVENT_TEXT_MAX || !VISIBLE.test(place)) throw new TemplateInputError("place");
  return { name, place };
}

function addHours(local: string, hours: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim()) as RegExpExecArray;
  const base = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5])));
  const end = new Date(base.getTime() + hours * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${end.getUTCFullYear()}-${pad(end.getUTCMonth() + 1)}-${pad(end.getUTCDate())}T${pad(end.getUTCHours())}:${pad(end.getUTCMinutes())}`;
}
