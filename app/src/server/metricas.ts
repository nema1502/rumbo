// Cifras de todo Rumbo. Los identificadores que permiten contar una sola vez nunca salen de acá.
import { stationCodesExpireAt } from "../lib/station-code.ts";
import { getDb, type Db } from "./base/index.ts";
import { solanaEnabled } from "./solana/index.ts";

const timezone = "America/La_Paz";
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: timezone, calendar: "iso8601", numberingSystem: "latn", year: "numeric", month: "2-digit", day: "2-digit",
});

// El orden y los separadores de format() dependen de la versión de ICU.
export function boliviaDay(ms: number): string {
  const parts = Object.fromEntries(calendar.formatToParts(ms).map(({ type, value }) => [type, value]));
  return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`;
}

function empty() {
  return {
    organizers: 0, creators: 0, events: 0, published: 0, people: 0,
    issued: 0, selfRegistered: 0, imported: 0, pending: 0, checkedIn: 0,
    redemptions: 0, visits: 0, frozenLists: 0, prizes: 0, raffleEvents: 0,
  };
}

type Counts = ReturnType<typeof empty>;

function midnight(day: string): number {
  const ms = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== day) throw new RangeError("Expected YYYY-MM-DD");
  return ms;
}

// Una baja anterior a la entrada se descuenta; una posterior no borra lo que pasó.
const countedPass = "(p.revoked_at IS NULL OR p.status = 'checked_in')";

// La foto y la consulta comparten las reglas de inclusión y el cambio de día.
export function metricFacts(db: Db, migrated: boolean) {
  // SQLite guarda texto ISO con zona; Postgres, timestamptz. Bolivia usa UTC-4 todo el año.
  const localDay = db.dialect === "sqlite" ? "date(at_time, '-4 hours')" : `to_char(at_time AT TIME ZONE '${timezone}', 'YYYY-MM-DD')`;
  // La persona es nueva el día de su primer pase que cuenta, no cuando se la cargó en un ensayo.
  // Se agrupa antes de pedir el período para no volver a contarla al mover el inicio.
  const returning = migrated ? "WHERE person_id NOT IN (SELECT person_id FROM passes WHERE metric_returning)" : "";
  return `
    WITH included AS (SELECT id, created_at, organizer_id, published FROM events WHERE counts_in_metrics),
    valid AS (
      SELECT p.id, p.event_id, p.person_id, p.created_at, p.status, p.import_run_id,
             COALESCE(p.checked_in_at, p.activated_at, p.created_at) AS entered_at
      FROM passes p JOIN included e ON e.id = p.event_id WHERE ${countedPass}
    ),
    facts(at_time, metric, raffle_id) AS (
      SELECT created_at, 'organizers', CAST(NULL AS TEXT) FROM organizers
      UNION ALL SELECT created_at, 'creators', NULL FROM organizers o WHERE EXISTS (SELECT 1 FROM included e WHERE e.organizer_id = o.id)
      UNION ALL SELECT created_at, 'events', NULL FROM included
      UNION ALL SELECT created_at, 'published', NULL FROM included WHERE published
      UNION ALL SELECT MIN(created_at), 'people', NULL FROM valid ${returning} GROUP BY person_id
      UNION ALL SELECT created_at, CASE WHEN status = 'pending' THEN 'pending' WHEN import_run_id IS NULL THEN 'selfRegistered' ELSE 'imported' END, NULL FROM valid
      UNION ALL SELECT entered_at, 'checkedIn', NULL FROM valid WHERE status = 'checked_in'
      UNION ALL SELECT MIN(r.scanned_at), 'redemptions', NULL FROM redemptions r JOIN valid p ON p.id = r.pass_id
        JOIN pass_benefits b ON b.pass_id = r.pass_id AND b.benefit_id = r.benefit_id
        WHERE NOT r.duplicate GROUP BY r.pass_id, r.benefit_id
      UNION ALL SELECT v.scanned_at, 'visits', NULL FROM stand_visits v JOIN valid p ON p.id = v.pass_id
      UNION ALL SELECT l.frozen_at, 'frozenLists', NULL FROM raffle_lists l JOIN included e ON e.id = l.event_id
      UNION ALL SELECT w.created_at, 'prizes', w.event_id FROM raffle_winners w JOIN valid p ON p.id = w.pass_id
    ),
    dated AS (SELECT ${localDay} AS day, metric, raffle_id FROM facts)`;
}

/** Días de Bolivia, ambos inclusive. Fuera de la foto se usa el estado actual. */
export async function getMetrics(first: string, last: string) {
  const start = midnight(first), end = midnight(last);
  if (end < start) throw new RangeError("Invalid period");
  const days = new Map<string, Counts>();
  for (let ms = start; ms <= end; ms += 86400000) days.set(new Date(ms).toISOString().slice(0, 10), empty());
  const totals = empty();
  const db = getDb();
  const migrated = Boolean(await db.one(db.dialect === "sqlite"
    ? "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'metric_days'"
    : "SELECT 1 WHERE to_regclass('metric_days') IS NOT NULL"));
  // El índice cerrado permite deduplicar con los días vivos sin exponer claves en la respuesta.
  const cutoff = migrated ? "COALESCE((SELECT MAX(day) FROM metric_days), '')" : "''";
  const rows = await db.all(`${metricFacts(db, migrated)},
    period AS (SELECT * FROM dated WHERE day BETWEEN ? AND ?)
    SELECT day, metric, raffle_id, COUNT(*) AS n FROM period WHERE day > ${cutoff} GROUP BY day, metric, raffle_id
    ${migrated ? `UNION ALL SELECT day, metric, NULL, amount FROM metric_days WHERE day BETWEEN ? AND ?
      UNION ALL SELECT day, 'savedRaffle', event_id, 0 FROM metric_raffle_days WHERE day BETWEEN ? AND ?` : ""}`,
    migrated ? [first, last, first, last, first, last] : [first, last]);

  // Cada fila de premios representa un evento en un día. En el período puede repetirse.
  const raffles = new Set<string>();
  for (const row of rows) {
    if (row.metric === "savedRaffle") {
      raffles.add(String(row.raffle_id));
      continue;
    }
    const counts = days.get(String(row.day))!;
    const metric = row.metric as keyof Counts;
    counts[metric] += Number(row.n);
    if (metric === "prizes" && row.raffle_id != null) {
      counts.raffleEvents++;
      raffles.add(String(row.raffle_id));
    }
  }
  for (const counts of days.values()) {
    counts.issued = counts.selfRegistered + counts.imported;
    for (const key of Object.keys(totals) as (keyof Counts)[]) totals[key] += counts[key];
  }
  totals.raffleEvents = raffles.size;

  // Al día en que terminó el evento le corresponde su asistencia completa, incluso si se inscribieron antes.
  const events = await db.all(`
    SELECT e.starts_at, e.ends_at, COUNT(p.id) AS issued, COUNT(CASE WHEN p.status = 'checked_in' THEN 1 END) AS entered
    FROM events e LEFT JOIN passes p ON p.event_id = e.id AND ${countedPass} AND p.status <> 'pending'
    WHERE e.counts_in_metrics GROUP BY e.id, e.starts_at, e.ends_at ORDER BY e.starts_at, e.id`);
  const attendance = [];
  const now = Date.now();
  for (const event of events) {
    const finish = event.ends_at ? Date.parse(String(event.ends_at)) : stationCodesExpireAt({ startsAt: String(event.starts_at), endsAt: null });
    if (!(finish <= now)) continue;
    const day = boliviaDay(finish);
    if (!days.has(day)) continue;
    const issued = Number(event.issued), checkedIn = Number(event.entered);
    attendance.push({ day, issued, checkedIn, ratio: issued ? checkedIn / issued : null });
  }
  return { timezone, chain: solanaEnabled() ? "solana" : "stellar", days: Array.from(days, ([day, counts]) => ({ day, ...counts })), totals, attendance };
}
