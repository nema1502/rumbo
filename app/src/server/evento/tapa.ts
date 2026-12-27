// Lo que hace falta para la tapa de un evento: su isla y cuánta gente hay en ella. Es un adorno al lado de los datos del
// evento: si algo no se puede leer, queda anotado y la página sale igual, sin la tapa.
import type { EventCoverData, EventIsland } from "../../components/world/cover/event-island.ts";
import { getDb, marks } from "../base/index.ts";
import { describeForLog } from "../log.ts";
import type { EventRecord } from "../repo.ts";
import { eventWorld, eventWorlds } from "../world/event-world.ts";
import { LOGO_TYPES } from "../world/logo.ts";
import { findLogo } from "../world/tables.ts";

async function orNothing<Result>(read: () => Promise<Result>): Promise<Result | undefined> {
  try {
    return await read();
  } catch (error) {
    console.warn(`[tapa] No se pudo leer la isla: ${describeForLog(error)}`);
    return undefined;
  }
}

export function eventCover(event: EventRecord): Promise<EventCoverData | undefined> {
  return orNothing(async () => {
    const [{ look, places }, people] = await Promise.all([eventWorld(event), countPeople(event.id)]);
    return { look, places, ...people };
  });
}

/** Cuántas personas tienen su credencial y cuántas ya entraron. Son totales: ni nombres, ni quién. */
async function countPeople(eventId: string): Promise<Pick<EventCoverData, "registered" | "entered">> {
  const rows = await getDb().all("SELECT status, COUNT(*) AS n FROM passes WHERE event_id = ? AND status != 'pending' GROUP BY status", [eventId]);
  const entered = Number(rows.find(({ status }) => status === "checked_in")?.n ?? 0);
  return { entered, registered: rows.reduce((total, { n }) => total + Number(n), 0) };
}

// ---------- La lista de eventos ----------

/** Lo que la lista dice de cada evento, por su id. Son siempre las mismas consultas, sean tres eventos o trescientos. */
export interface ListedEvents {
  islands: ReadonlyMap<string, EventIsland>;
  /** Los que tienen una entrada gratis para quien se inscribe solo. */
  free: ReadonlySet<string>;
}

export async function describeEvents(events: readonly EventRecord[]): Promise<ListedEvents> {
  if (events.length === 0) return { islands: new Map(), free: new Set() };
  const ids = events.map(({ id }) => id);
  const [islands, freeRows] = await Promise.all([
    orNothing(() => eventWorlds(events)),
    getDb().all(`SELECT DISTINCT event_id FROM ticket_types WHERE price_usdc = 0 AND credential_kind = 'attendee' AND event_id IN (${marks(ids)})`, ids),
  ]);
  return { islands: islands ?? new Map(), free: new Set(freeRows.map((row) => String(row.event_id))) };
}

// ---------- La imagen de compartir ----------

/**
 * La tapa con el logo adentro, como dato. Quien arma la imagen de compartir no abre las rutas de la app, y solo sabe de PNG y
 * JPG: con otro tipo, o si no está, la bandera lleva su dibujo.
 */
export async function withEmbeddedLogo(cover: EventCoverData): Promise<EventCoverData> {
  const file = cover.look.logoUrl?.split("/").at(-1);
  const logo = file ? await orNothing(() => findLogo(file)) : null;
  const isKnown = logo?.type === "png" || logo?.type === "jpg";
  const logoUrl = isKnown ? `data:${LOGO_TYPES[logo.type]};base64,${Buffer.from(logo.bytes).toString("base64")}` : null;
  return { ...cover, look: { ...cover.look, logoUrl } };
}
