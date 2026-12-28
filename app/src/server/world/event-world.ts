// La isla de un evento como está hoy: cómo se ve, qué lugares tiene y qué se eligió en cada uno. La piden la lista de
// eventos, su página, la imagen de compartir, la credencial y la pantalla en vivo. Los lugares salen de lo que el evento de
// verdad entrega, así que uno armado a mano, o antes de que hubiera islas, también tiene la suya.
import { getTemplate, isSlot, type TemplateId } from "../../lib/plantillas.ts";
import type { Credential } from "../../world/credentials.ts";
import { shownPlaces } from "../../world/plan.ts";
import { defaultLook } from "../../world/templates.ts";
import type { OptionalPlaceId, PlaceOptions, WorldLook } from "../../world/types.ts";
import { getDb, marks, type Row } from "../base/index.ts";
import { eventsWithGate } from "../presencia/tablas.ts";
import type { EventRecord } from "../repo.ts";
import { eventsWithBallot } from "../voto/tabla.ts";
import { readWorlds, type SavedWorld } from "./tables.ts";

/** Lo que piden World y FlatMap para dibujarla. */
export interface EventWorld {
  /** Qué tipo de evento es, o null si se armó a mano: dice cómo se llama cada lugar. */
  template: TemplateId | null;
  look: WorldLook;
  places: OptionalPlaceId[];
  options: PlaceOptions;
}

export async function eventWorld(event: EventRecord): Promise<EventWorld> {
  return worldOf(event, await readEvents([event]));
}

/** Las islas de varios eventos, por su id. Son siempre las mismas consultas, sean tres eventos o trescientos. */
export async function eventWorlds(events: readonly EventRecord[]): Promise<Map<string, EventWorld>> {
  if (events.length === 0) return new Map();
  const saved = await readEvents(events);
  return new Map(events.map((event) => [event.id, worldOf(event, saved)]));
}

// ---------- Lo que hay en la base ----------

interface SavedEvents {
  /** Una fila por cada beneficio que trae cada tipo de credencial, y una sola si no trae ninguno. */
  credentials: ReadonlyMap<string, Row[]>;
  benefits: ReadonlyMap<string, Row[]>;
  booths: ReadonlyMap<string, number>;
  withBallot: ReadonlySet<string>;
  withGate: ReadonlySet<string>;
  worlds: ReadonlyMap<string, SavedWorld>;
}

const byEvent = (rows: Row[]): Map<string, Row[]> => Map.groupBy(rows, (row) => String(row.event_id));

async function readEvents(events: readonly EventRecord[]): Promise<SavedEvents> {
  const db = getDb();
  const ids = events.map(({ id }) => id);
  const [credentials, benefits, booths, withBallot, withGate, worlds] = await Promise.all([
    db.all(
      `SELECT t.event_id, t.id, t.template_slot, t.credential_kind, t.price_usdc, b.template_key, b.kind FROM ticket_types t
       LEFT JOIN ticket_type_benefits l ON l.ticket_type_id = t.id LEFT JOIN benefits b ON b.id = l.benefit_id
       WHERE t.event_id IN (${marks(ids)})`,
      ids,
    ),
    // El premio de la ruta de stands no es el del sorteo.
    db.all(
      `SELECT event_id, template_key, kind, stock FROM benefits b
       WHERE event_id IN (${marks(ids)}) AND NOT EXISTS (SELECT 1 FROM route_goals g WHERE g.prize_benefit_id = b.id)`,
      ids,
    ),
    db.all(`SELECT event_id, COUNT(*) AS n FROM stands WHERE event_id IN (${marks(ids)}) GROUP BY event_id`, ids),
    eventsWithBallot(ids),
    eventsWithGate(ids),
    readWorlds(events),
  ]);
  return {
    credentials: byEvent(credentials),
    benefits: byEvent(benefits),
    booths: new Map(booths.map((row) => [String(row.event_id), Number(row.n)])),
    withBallot,
    withGate,
    worlds,
  };
}

// ---------- De las filas a la isla ----------

/** Lo que se propone para un evento que no dice cuánta gente entra. */
const UNKNOWN_CAPACITY = 100;

function worldOf(event: EventRecord, saved: SavedEvents): EventWorld {
  const template = getTemplate(event.template);
  const world = saved.worlds.get(event.id);
  const benefits = saved.benefits.get(event.id) ?? [];
  const keyed = benefits.map((row) => ({ key: benefitKey(row, template?.id ?? null), stock: row.stock }));
  // Con los stands creados valen los que hay; antes, los que se eligieron.
  const booths = saved.booths.get(event.id) ?? (world?.boothsCreated ? null : (world?.booths ?? null));
  const shown = shownPlaces({
    template: template?.id ?? null,
    capacity: event.capacity ?? template?.capacity ?? UNKNOWN_CAPACITY,
    credentials: credentialsOf(saved.credentials.get(event.id) ?? [], template?.id ?? null),
    stockOf: (key) => {
      const stock = keyed.find((benefit) => benefit.key === key)?.stock ?? null;
      return stock === null ? null : Number(stock);
    },
    raffle: keyed.some(({ key }) => key === "prize"),
    teams: event.teamSignup,
    fountain: saved.withGate.has(event.id),
    vote: saved.withBallot.has(event.id) || (world?.topic ?? null) !== null,
    booths,
    topic: world?.topic ?? null,
    perPerson: world?.perPerson ?? null,
  });
  return { ...shown, template: template?.id ?? null, look: world?.look ?? defaultLook(template?.id ?? null) };
}

/**
 * La clave de un beneficio, como la de las plantillas. En un evento armado a mano sale de qué es: el almuerzo, la polera o el
 * premio. Lo demás (una taza, seguir una cuenta) no tiene un lugar en la isla.
 */
function benefitKey(row: Row, template: TemplateId | null): string | null {
  if (typeof row.template_key === "string") return row.template_key;
  return template === null && (row.kind === "lunch" || row.kind === "merch" || row.kind === "prize") ? row.kind : null;
}

/** Los tipos de credencial del evento con lo que trae cada uno. */
function credentialsOf(rows: Row[], template: TemplateId | null): Credential[] {
  return [...Map.groupBy(rows, (row) => String(row.id)).values()].flatMap((lines) => {
    const [{ template_slot, credential_kind, price_usdc }] = lines;
    // A mano, la entrada que se paga es otra que la de quien asiste gratis, aunque las dos digan "attendee".
    const paid = credential_kind === "attendee" && Number(price_usdc) > 0;
    const slot = template_slot ?? (paid ? "attendeePaid" : credential_kind);
    if (!isSlot(slot)) return [];
    const benefits = lines.map((line) => benefitKey(line, template)).filter((key) => key !== null);
    return [{ slot, included: true, benefits }];
  });
}
