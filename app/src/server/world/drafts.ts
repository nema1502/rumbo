// Un evento que se arma como isla, de este lado: abrir un borrador, crearlo con el plan entero de una vez, y guardarle lo
// que cambió. El borrador y los datos del evento pasan por las mismas revisiones que el formulario de siempre
// (kit/guardar-borrador.ts); acá se suma lo que solo elige la isla (tables.ts). Las acciones que lo usan leen la sesión y
// deciden a dónde se sigue: src/app/admin/nuevo/actions.ts y src/app/admin/[slug]/armar/actions.ts.
import { createHash } from "node:crypto";
import type { Lang } from "../../i18n/index.ts";
import { draftForm, endOf, extrasOf, newEventInput, planFromDraft } from "../../world/plan.ts";
import type { SaveError } from "../../world/saving.ts";
import type { OptionalPlaceId, WorldPlan } from "../../world/types.ts";
import { BUSY } from "../compartido.ts";
import { draftVersion, isoToLocal, readDraft, type DraftErrorCode, type DraftView } from "../kit/borrador.ts";
import { releaseContracts } from "../kit/contratos-del-evento.ts";
import { createEventAs, type CreateRefusal, type Creator } from "../kit/crear-evento.ts";
import { writeDraft } from "../kit/guardar-borrador.ts";
import { TemplateInputError, checkTemplateInput, cleanText, localToIso, type NewEventFromTemplate, type TemplateError } from "../kit/plantillas.ts";
import { withPublishTurn } from "../kit/publicar.ts";
import { describeForLog } from "../log.ts";
import { presenceOffered } from "../presencia/tablas.ts";
import type { EventRecord, Organizer, Repo } from "../repo.ts";
import { canCreateBallots } from "../voto/despliegue.ts";
import { parsePlan } from "./parse-plan.ts";
import { readWorld, saveWorld, type LogoChange } from "./tables.ts";

type Refusal = { ok: false; error: SaveError };
const refuse = (error: SaveError): Refusal => ({ ok: false, error });

// ---------- Abrir ----------

/** Los lugares que este servidor no puede cumplir: la votación y el auspicio necesitan sus contratos. La isla no los ofrece. */
export function missingPlaces(): OptionalPlaceId[] {
  const missing: OptionalPlaceId[] = [];
  if (!canCreateBallots()) missing.push("vote");
  if (!presenceOffered()) missing.push("fountain");
  return missing;
}

const without = (plan: WorldPlan, ids: readonly OptionalPlaceId[]): WorldPlan => ({ ...plan, places: plan.places.filter((id) => !ids.includes(id)) });

/** Lo que esa cuenta suele poner: la ciudad y quién organiza de su último evento. Si es el primero, el nombre de la cuenta. */
export async function usualAnswers(repo: Repo, organizer: Organizer | null): Promise<{ city: string; organizer: string }> {
  const last = organizer ? (await repo.listEventsByOrganizer(organizer.id)).at(0) : undefined;
  return { city: last?.place ?? "", organizer: last?.organizerName ?? organizer?.name ?? "" };
}

/** Un borrador abierto como isla, con lo que la pantalla necesita para armarla y volver a guardarla. */
export interface OpenedIsland {
  plan: WorldPlan;
  /** La huella de lo que se muestra. Vuelve al guardar: si no coincide, alguien del equipo guardó en el medio. */
  version: string;
  missing: OptionalPlaceId[];
  /** Los que ya no se pueden sacar: su contrato se creó en un publicar que quedó a medias. */
  fixed: OptionalPlaceId[];
}

/** Null si el evento no salió de una plantilla: ese no se arma como isla. */
export async function openIsland(repo: Repo, event: EventRecord, lang: Lang): Promise<OpenedIsland | null> {
  return (await readIsland(repo, event, lang))?.island ?? null;
}

async function readIsland(repo: Repo, event: EventRecord, lang: Lang): Promise<{ draft: DraftView; island: OpenedIsland } | null> {
  const [draft, world, draftPrint] = await Promise.all([readDraft(repo, event, lang), readWorld(event), draftVersion(repo, event)]);
  if (!draft) return null;
  // La fuente que ya se eligió sigue ahí aunque este servidor haya dejado de ofrecerla.
  const missing = missingPlaces().filter((id) => id !== "fountain" || draft.sponsorPays === null);
  const fixed: OptionalPlaceId[] = draft.sponsorPays?.fixed ? ["fountain"] : [];
  const plan = planFromDraft({ ...event, startsAtLocal: isoToLocal(event.startsAt, event.timezone) }, draft, world);
  const { name, startsAt, place, venue, organizerName, capacity } = event;
  const shown = [draftPrint, name, startsAt, place, venue, organizerName, capacity, world, fixed];
  const version = createHash("sha256").update(JSON.stringify(shown), "utf8").digest("hex").slice(0, 32);
  return { draft, island: { plan: without(plan, missing), version, missing, fixed } };
}

// ---------- Crear ----------

/** El evento creado. Con `problem`, existe pero no quedó todo lo que se eligió: se sigue desde su borrador, sin crear otro. */
export type CreatedIsland = { ok: true; event: EventRecord; problem: SaveError | null } | CreateRefusal | Refusal;

/**
 * Crea el evento con todo lo que se ve en la isla. Lo que no sirve se dice antes de crear nada ni gastar un turno del tope. Con
 * `publishing` sigue derecho a publicarse: ahí tampoco sirve una fecha que ya pasó.
 */
export async function createFromPlan(repo: Repo, creator: Creator, raw: unknown, lang: Lang, publishing = false): Promise<CreatedIsland> {
  const parsed = parsePlan(raw);
  if (!parsed.ok) return parsed;
  const plan = without(parsed.plan, missingPlaces());
  const organizer = cleanText(plan.organizer) || (await usualAnswers(repo, creator.organizer)).organizer;
  const input = { ...newEventInput({ ...plan, organizer }), lang };
  if (publishing && isOver(checked(input))) return refuse("date");
  const created = await createEventAs(repo, creator, input);
  if (!created.ok) return created;
  return { ...created, problem: await fillNewEvent(repo, created.event, plan, parsed.logo, lang) };
}

/** Los datos del evento, revisados como al crearlo. Si algo no sirve, cuál. */
function checked(input: NewEventFromTemplate): ReturnType<typeof checkTemplateInput> | TemplateError {
  try {
    return checkTemplateInput(input);
  } catch (error) {
    if (error instanceof TemplateInputError) return error.field;
    throw error;
  }
}

/** Si ya habría terminado. De lo que no sirve se ocupa quien lo crea, que sabe decir qué es. */
const isOver = (event: ReturnType<typeof checked>): boolean => typeof event !== "string" && Date.parse(event.endsAt ?? event.startsAt) <= Date.now();

/** El evento recién creado trae lo que propone su plantilla: acá pasa a tener lo de la isla. */
async function fillNewEvent(repo: Repo, event: EventRecord, plan: WorldPlan, logo: LogoChange, lang: Lang): Promise<SaveError | null> {
  try {
    const draft = await readDraft(repo, event, lang);
    if (!draft) return "general";
    const problem = await writeDraft(repo, event, draft.template, draftForm(plan, draft), lang);
    if (problem) return explained(problem);
    await keepWorld(event, plan, logo);
    return null;
  } catch (error) {
    console.error(`[isla] El evento ${event.id} se creó, pero no se pudo guardar su isla: ${describeForLog(error)}`);
    return "general";
  }
}

// ---------- Guardar ----------

export type SavedIsland = { ok: true; island: OpenedIsland } | Refusal;
type AlreadyPublished = { ok: false; error: "yaPublicado" };

/** Lo que se espera a que otra persona termine de guardar el mismo borrador. Publicar tarda más, y ahí se contesta que está ocupado. */
const TURN_PATIENCE_MS = 2500;
const TURN_RETRY_MS = 120;

async function withTurnSoon<T>(eventId: string, work: () => Promise<T>): Promise<T | typeof BUSY> {
  const started = Date.now();
  for (;;) {
    const outcome = await withPublishTurn(eventId, work);
    if (outcome !== BUSY || Date.now() - started > TURN_PATIENCE_MS) return outcome;
    await new Promise((resolve) => setTimeout(resolve, TURN_RETRY_MS));
  }
}

/** Qué se quiere guardar: el plan que llegó, la huella con la que se abrió, y si sigue derecho a publicarse. */
interface SaveRequest {
  raw: unknown;
  version: string;
  publishing: boolean;
}

/** Guarda la isla de un borrador, si sigue como se la mostró (`version`). */
export async function saveIsland(repo: Repo, event: EventRecord, { raw, version, publishing }: SaveRequest, lang: Lang): Promise<SavedIsland | AlreadyPublished> {
  // Con el turno de publicar: mientras un paso crea un contrato, el evento no cambia debajo de él.
  const saved = await withTurnSoon(event.id, async () => {
    const fresh = (await repo.getEventById(event.id)) ?? event;
    if (fresh.published) return { ok: false, error: "yaPublicado" } as const;
    const opened = await readIsland(repo, fresh, lang);
    if (!opened) return refuse("general");
    const { draft, island } = opened;
    if (version !== island.version) return refuse("cambiado");

    const parsed = parsePlan(raw, island.plan.look.logoUrl);
    if (!parsed.ok) return parsed;
    const plan = without(parsed.plan, island.missing);
    if (plan.template !== draft.template.id || island.fixed.some((id) => !plan.places.includes(id))) return refuse("general");
    if (publishing && hasPassed(fresh, plan, draft, island.plan)) return refuse("date");
    const problem = await writeIsland(repo, fresh, draft, { plan, logo: parsed.logo, before: island.plan }, lang);
    if (problem) return refuse(problem);

    const kept = await openIsland(repo, (await repo.getEventById(event.id)) ?? fresh, lang);
    return kept ? ({ ok: true, island: kept } as const) : refuse("general");
  });
  return saved === BUSY ? refuse("publicando") : saved;
}

/** Si el borrador, con esa fecha, ya terminó. Se mira antes de guardar: así la pantalla sigue con la huella que tiene. */
function hasPassed(event: EventRecord, plan: WorldPlan, draft: DraftView, before: WorldPlan): boolean {
  const ends = localToIso(endOf(plan, draft, before) || plan.startsAtLocal, event.timezone);
  return ends !== null && Date.parse(ends) <= Date.now();
}

interface IslandChange {
  plan: WorldPlan;
  logo: LogoChange;
  before: WorldPlan;
}

async function writeIsland(repo: Repo, event: EventRecord, draft: DraftView, { plan, logo, before }: IslandChange, lang: Lang): Promise<SaveError | null> {
  const basics = basicsOf(event, plan, before, lang);
  if (typeof basics === "string") return basics;
  // El cupo es fijo en cada contrato: los que dejó preparados un publicar a medias ya no sirven.
  if (basics.capacity !== event.capacity && !(await releaseContracts(repo, event))) return "preparadas";
  // El borrador va primero, y con el inicio nuevo, porque el final se mira contra él: si algo no sirve, no quedó nada a medias.
  const problem = await writeDraft(repo, { ...event, startsAt: basics.startsAt }, draft.template, draftForm(plan, draft, before), lang);
  if (problem) return explained(problem);
  await repo.updateEvent(event.id, basics);
  await keepWorld(event, plan, logo);
  return null;
}

/** Lo que se le cambia al evento, o qué dato no sirve. La zona horaria quedó fija al crearlo. */
function basicsOf(event: EventRecord, plan: WorldPlan, before: WorldPlan, lang: Lang) {
  const data = checked({ ...newEventInput(plan), lang, timezone: event.timezone });
  if (typeof data === "string") return data;
  const { name, place, organizerName, startsAt, capacity } = data;
  const moved = plan.startsAtLocal !== before.startsAtLocal;
  return { name, place, venue: cleanText(plan.venue) || null, organizerName, capacity, startsAt: moved ? startsAt : event.startsAt };
}

async function keepWorld(event: EventRecord, plan: WorldPlan, logo: LogoChange): Promise<void> {
  if (await saveWorld(event.id, extrasOf(plan), logo)) return;
  console.warn(`[isla] El evento ${event.id} quedó con la isla de su plantilla: falta correr la migración 033 (pnpm db:migrate)`);
}

/** Con lo que manda la isla el borrador solo falla por lo que ya estaba preparado, o por la base: lo demás viene revisado. */
const explained = (problem: DraftErrorCode | "general"): SaveError => (problem === "preparadas" ? "preparadas" : "general");
