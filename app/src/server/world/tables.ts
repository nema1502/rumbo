// Lo que se guarda de la isla de cada evento (event_worlds y event_logos, migración 033): cómo se ve, lo que se eligió al
// armarla y el borrador no guarda, y el logo de su bandera. Un evento sin fila se ve como propone su plantilla.
import { getTemplate } from "../../lib/plantillas.ts";
import { BALLOT_TOPICS } from "../../world/places.ts";
import type { WorldExtras } from "../../world/plan.ts";
import { defaultLook } from "../../world/templates.ts";
import { ACCENT_IDS, EMBLEM_IDS, THEME_IDS } from "../../world/types.ts";
import { getDb, marks, type Db, type Row } from "../base/index.ts";
import type { EventRecord } from "../repo.ts";
import { isLogoType, logoId, logoPath, parseLogoFile, type Logo } from "./logo.ts";

export interface SavedWorld extends WorldExtras {
  /** Los stands ya se crearon: desde ahí valen los que hay, no cuántos se habían elegido. */
  boothsCreated: boolean;
}

/** De un evento, lo que hace falta para leer su isla. */
type EventRef = Pick<EventRecord, "id" | "template">;

let ready = false;

/** Postgres se migra aparte del despliegue: hasta que corra la 033, todo se ve como su plantilla. Se recuerda que está, nunca que falta. */
async function tablesReady(): Promise<boolean> {
  if (ready) return true;
  const db = getDb();
  ready = db.dialect !== "postgres" || Boolean((await db.one("SELECT to_regclass('event_logos') IS NOT NULL AS ready"))?.ready);
  return ready;
}

// ---------- Leer ----------

/** Lo guardado, si es de una lista cerrada. Un valor que hoy no existe lo escribió un código más nuevo: vale el de respaldo. */
function known<V extends string>(list: readonly V[], saved: unknown, fallback: V): V {
  return list.find((value) => value === saved) ?? fallback;
}

const numberOrNull = (value: unknown): number | null => (value === null ? null : Number(value));

function rowToWorld(row: Row, { template }: EventRef): SavedWorld {
  const proposed = defaultLook(getTemplate(template)?.id ?? null);
  const cents = numberOrNull(row.per_person_cents);
  return {
    look: {
      theme: known(THEME_IDS, row.theme, proposed.theme),
      accent: known(ACCENT_IDS, row.accent, proposed.accent),
      emblem: known(EMBLEM_IDS, row.emblem, proposed.emblem),
      logoUrl: isLogoType(row.logo_type) ? logoPath(String(row.logo_id), row.logo_type) : null,
    },
    booths: numberOrNull(row.booths),
    topic: BALLOT_TOPICS.find((topic) => topic === row.vote_topic) ?? null,
    perPerson: cents === null ? null : cents / 100,
    boothsCreated: row.booths_created_at !== null,
  };
}

/** Lo guardado de cada evento, por su id. Falta el que nadie armó como isla. */
export async function readWorlds(events: readonly EventRef[]): Promise<Map<string, SavedWorld>> {
  if (events.length === 0 || !(await tablesReady())) return new Map();
  const rows = await getDb().all(
    `SELECT w.*, l.id AS logo_id, l.type AS logo_type FROM event_worlds w
     LEFT JOIN event_logos l ON l.event_id = w.event_id WHERE w.event_id IN (${marks(events)})`,
    events.map(({ id }) => id),
  );
  const rowOf = new Map(rows.map((row) => [String(row.event_id), row]));
  return new Map(
    events.flatMap((event) => {
      const row = rowOf.get(event.id);
      return row ? [[event.id, rowToWorld(row, event)] as const] : [];
    }),
  );
}

export async function readWorld(event: EventRef): Promise<SavedWorld | null> {
  return (await readWorlds([event])).get(event.id) ?? null;
}

/** El logo de esa dirección ("3f9a....png"), o null si ya no está. */
export async function findLogo(file: string): Promise<Logo | null> {
  const asked = parseLogoFile(file);
  if (!asked || !(await tablesReady())) return null;
  const row = await getDb().one("SELECT bytes FROM event_logos WHERE id = ? AND type = ?", [asked.id, asked.type]);
  return row?.bytes instanceof Uint8Array ? { type: asked.type, bytes: new Uint8Array(row.bytes) } : null;
}

// ---------- Guardar ----------

/** Qué se hace con el logo al guardar: dejar el que hay, sacarlo, o poner este. */
export type LogoChange = "keep" | "remove" | Logo;

/** Guarda la isla de un evento, todo junto. Devuelve false si a la base todavía le falta la migración 033. */
export async function saveWorld(eventId: string, { look, booths, topic, perPerson }: WorldExtras, logo: LogoChange): Promise<boolean> {
  if (!(await tablesReady())) return false;
  await getDb().transaction(async (tx) => {
    const now = new Date().toISOString();
    await tx.run(
      `INSERT INTO event_worlds (event_id, theme, accent, emblem, booths, vote_topic, per_person_cents, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (event_id) DO UPDATE SET theme = excluded.theme, accent = excluded.accent, emblem = excluded.emblem, booths = excluded.booths,
         vote_topic = excluded.vote_topic, per_person_cents = excluded.per_person_cents, updated_at = excluded.updated_at`,
      [eventId, look.theme, look.accent, look.emblem, booths, topic, perPerson === null ? null : Math.round(perPerson * 100), now],
    );
    if (logo === "keep") return;
    await tx.run("DELETE FROM event_logos WHERE event_id = ?", [eventId]);
    if (logo === "remove") return;
    const row = [eventId, logoId(eventId, logo), logo.type, logo.bytes, now];
    await tx.run("INSERT INTO event_logos (event_id, id, type, bytes, created_at) VALUES (?, ?, ?, ?, ?)", row);
  });
  return true;
}

/**
 * Corre `create` con cuántos stands pide la isla, una sola vez en la vida del evento: anotarlo y crearlos entran juntos, así
 * que dos pestañas publicando no los repiten y uno que se borre después no vuelve.
 */
export async function createBoothsOnce(eventId: string, create: (tx: Db, count: number) => Promise<void>): Promise<boolean> {
  if (!(await tablesReady())) return false;
  return getDb().transaction(async (tx) => {
    const row = await tx.one(
      "UPDATE event_worlds SET booths_created_at = ? WHERE event_id = ? AND booths IS NOT NULL AND booths_created_at IS NULL RETURNING booths",
      [new Date().toISOString(), eventId],
    );
    if (!row) return false;
    await create(tx, Number(row.booths));
    return true;
  });
}
