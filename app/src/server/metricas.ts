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

export function todaysMetrics() {
  const today = boliviaDay(Date.now());
  return getMetrics(today, today);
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

/** Días de Bolivia, ambos inclusive. Publicación y creación de eventos reflejan el estado actual. */
export async function getMetrics(first: string, last: string) {
  const metrics = await period(first, last);
  const events = await attendanceFor(first, last);
  const attendance = events.map(({ day, issued, checkedIn, ratio }) => ({ day, issued, checkedIn, ratio }));
  return { ...metrics, attendance };
}

// La foto y la consulta comparten las reglas de inclusión y el cambio de día.
export function metricFacts(db: Db, migrated: boolean) {
  // SQLite guarda texto ISO con zona; Postgres, timestamptz. Bolivia usa UTC-4 todo el año.
  const localDay = db.dialect === "sqlite" ? "date(at_time, '-4 hours')" : `to_char(at_time AT TIME ZONE '${timezone}', 'YYYY-MM-DD')`;
  // Una cuenta la tiene cualquiera que entra, también quien solo asiste (organizers). Organiza desde el día en que creó su primer evento
  // (creators). Y la persona es nueva el día de su primer pase que cuenta, no cuando se la cargó en un ensayo.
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
      UNION ALL SELECT MIN(created_at), 'creators', NULL FROM included WHERE organizer_id IS NOT NULL GROUP BY organizer_id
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

async function period(first: string, last: string) {
  const start = midnight(first), end = midnight(last);
  if (end < start) throw new RangeError("Invalid period");
  const days = new Map<string, Counts>();
  for (let ms = start; ms <= end; ms += 86400000) days.set(new Date(ms).toISOString().slice(0, 10), empty());
  const totals = empty();
  const db = getDb();
  const migrated = Boolean(await db.one(db.dialect === "sqlite"
    ? "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'metric_days'"
    : "SELECT 1 WHERE to_regclass('metric_days') IS NOT NULL"));
  const cutoff = migrated ? "COALESCE((SELECT MAX(day) FROM metric_days WHERE metric = 'people'), '')" : "''";
  const rows = await db.all(`${metricFacts(db, migrated)}
    SELECT day, metric, raffle_id, COUNT(*) AS n FROM dated
    WHERE day BETWEEN ? AND ? AND (metric <> 'people' OR day > ${cutoff})
    GROUP BY day, metric, raffle_id
    ${migrated ? `UNION ALL SELECT day, metric, NULL, amount FROM metric_days
      WHERE metric = 'people' AND day BETWEEN ? AND ?` : ""}`,
    migrated ? [first, last, first, last] : [first, last]);

  // Cada fila de premios representa un evento en un día. En el período puede repetirse.
  const raffles = new Set<string>();
  for (const row of rows) {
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

  return { timezone, chain: solanaEnabled() ? "solana" : "stellar", days: Array.from(days, ([day, counts]) => ({ day, ...counts })), totals };
}

// Al día en que terminó el evento le corresponde su asistencia completa, incluso si se inscribieron antes.
async function attendanceFor(first: string, last: string) {
  const events = await getDb().all(`
    SELECT e.starts_at, e.ends_at, CASE WHEN e.published THEN e.name END AS title, COUNT(p.id) AS issued, COUNT(CASE WHEN p.status = 'checked_in' THEN 1 END) AS entered
    FROM events e LEFT JOIN passes p ON p.event_id = e.id AND ${countedPass} AND p.status <> 'pending'
    WHERE e.counts_in_metrics GROUP BY e.id, e.starts_at, e.ends_at, e.published, e.name ORDER BY e.starts_at, e.id`);
  const attendance = [];
  const now = Date.now();
  for (const event of events) {
    const finish = event.ends_at ? Date.parse(String(event.ends_at)) : stationCodesExpireAt({ startsAt: String(event.starts_at), endsAt: null });
    if (!(finish <= now)) continue;
    const day = boliviaDay(finish);
    if (day < first || day > last) continue;
    const issued = Number(event.issued), checkedIn = Number(event.entered);
    attendance.push({ title: event.title == null ? null : String(event.title), day, issued, checkedIn, ratio: issued ? checkedIn / issued : null });
  }
  return attendance;
}

export const periods = [7, 30, 90] as const;

function windowDays(query: unknown) {
  const size = periods.find((n) => String(n) === query) ?? 30;
  const end = midnight(boliviaDay(Date.now()));
  const ago = (days: number) => new Date(end - days * 86400000).toISOString().slice(0, 10);
  return { first: ago(size - 1), last: ago(0), priorStart: ago(size * 2 - 1), priorEnd: ago(size) };
}

export async function eventTable(query: unknown) {
  const { first, last } = windowDays(query);
  return attendanceFor(first, last);
}

export async function dashboard(query: unknown) {
  const { first, last, priorStart, priorEnd } = windowDays(query);
  const current = await period(first, last);
  const previous = await period(priorStart, priorEnd);
  const db = getDb();
  const start = await db.one(`SELECT MIN(CASE WHEN kind = 'visita' THEN day END) AS visits,
    MIN(CASE WHEN kind = 'entro_organizador' THEN day END) AS logins FROM metric_counts WHERE day <= ?`, [last]);
  const since = start?.visits ? String(start.visits) : null;
  const rows = await db.all(`SELECT day, kind, page, SUM(total) AS n FROM metric_counts
    WHERE day BETWEEN ? AND ? GROUP BY day, kind, page`, [priorStart, last]);
  function signals(from: string, to: string) {
    const range = rows.filter((r) => String(r.day) >= from && String(r.day) <= to);
    function sum(kind: string, page?: string) {
      return range.reduce((n, r) => n + (r.kind === kind && (!page || r.page === page) ? Number(r.n) : 0), 0);
    }
    // Antes de la primera señal no conocemos la cobertura. Nunca sumar navegadores entre días.
    const covered = since && from >= since;
    // Si solo llegó «otra», pudo perderse la primera visita del día.
    const firstVisits = from === to ? sum("navegador") - sum("navegador", "otra") : null;
    return {
      views: covered ? sum("visita") : null,
      browsers: firstVisits || null,
      logins: start?.logins && from >= String(start.logins) ? sum("entro_organizador") : null,
      eventViews: covered ? sum("visita", "/e/[slug]") : null,
      opened: covered ? sum("inscripcion_abierta") : null,
      completed: covered ? sum("inscripcion_lista") : null,
    };
  }
  return {
    since, attendance: await attendanceFor(first, last), chain: current.chain,
    days: current.days.map((d) => ({ ...d, ...signals(d.day, d.day) })),
    totals: { ...current.totals, ...signals(first, last) },
    previous: { ...previous.totals, ...signals(priorStart, priorEnd) },
  };
}

export type Dashboard = Awaited<ReturnType<typeof dashboard>>;
