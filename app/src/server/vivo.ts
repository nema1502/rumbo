// La pantalla en vivo para proyectar en el evento: los números que sube a la sala (quienes entraron, cada canje que no es
// premio con sus entregados y su tope, el ranking de la ruta de stands, cuánta gente participa del sorteo) y los totales que
// mueven la isla (vivo/isla.ts). Nunca lleva correos: el ranking usa el nombre de pila o el alias que cada persona eligió
// (src/server/stands.ts). Se pide cada tres segundos: casi todo sale de la base, y lo de la red se recuerda un rato.
//
// En la carpeta vivo/ está lo demás: la lista del sorteo, el enlace del proyector, quién puede ver la pantalla y qué se le manda,
// y las horas para "El día otra vez".
import type { Served } from "../world/tables.ts";
import type { WorldState } from "../world/types.ts";
import { getDb } from "./base/index.ts";
import { isRafflePrize } from "./evento/incluye.ts";
import type { BenefitKind, EventRecord } from "./repo.ts";
import { effectiveTarget, getRouteGoal, listStands, routeRanking, LIVE_RANKING_SIZE, type RankingRow } from "./stands.ts";
import { recentCharacters, worldState } from "./vivo/isla.ts";
import { countRaffleParticipants, getFrozenRaffle, type FrozenRaffle } from "./vivo/lista-sorteo.ts";

export * from "./vivo/lista-sorteo.ts";
export * from "./vivo/proyector.ts";

export interface LiveTally {
  /** Entregados hasta ahora. */
  delivered: number;
  /** Cuántos corresponden a las credenciales emitidas. */
  granted: number;
}

/** Un canje del evento (que no sea premio), con su cuenta para la pantalla. Entregados son personas distintas. */
export interface LiveBenefit extends Served {
  /** Tope: cuántos corresponden a las credenciales emitidas (el pase pendiente de pago todavía no cuenta). */
  granted: number;
}

export interface LiveState {
  generatedAt: string;
  /** Va la ciudad y no la dirección: puede ser la casa de alguien, y a la pared la abre quien tenga su enlace. */
  event: { slug: string; name: string; startsAt: string; endsAt: string | null; timezone: string; place: string };
  /** Credenciales emitidas (activas o que ya entraron). */
  issued: number;
  capacity: number | null;
  /** Personas que entraron. */
  entered: number;
  /** El resumen de los almuerzos: entregados y tope, sumando cada canje de ese tipo. */
  lunch: LiveTally;
  /** El resumen de la merch: igual, entre todos los canjes de ese tipo. */
  merch: LiveTally;
  /** Cada canje que no es premio, en el orden de la base: la pantalla dibuja una cifra por canje. */
  benefits: LiveBenefit[];
  route: {
    enabled: boolean;
    /** La meta efectiva ("4"), o null si no hay meta. */
    target: number | null;
    standCount: number;
    /** Personas que completaron la ruta. */
    completed: number;
    ranking: RankingRow[];
  };
  raffle: {
    /** Las credenciales de asistente que entraron: las que participan si se congela ahora. */
    eligible: number;
    /** La lista ya congelada, si quien organiza la congeló: esa es la que se sortea. */
    frozen: FrozenRaffle | null;
  };
  /** Los totales que mueven la isla del evento. */
  world: WorldState;
  /** Solo para el vivo: el día grabado conserva world sin personajes. */
  characters?: WorldState["characters"];
  champion?: WorldState["champion"];
}

const n = (value: unknown): number => Number(value ?? 0);
const textOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));

async function countPasses(eventId: string): Promise<Pick<LiveState, "issued" | "entered">> {
  const row = await getDb().one(
    `SELECT SUM(CASE WHEN status != 'pending' THEN 1 ELSE 0 END) AS issued,
            SUM(CASE WHEN status = 'checked_in' THEN 1 ELSE 0 END) AS entered
     FROM passes WHERE event_id = ? AND (revoked_at IS NULL OR status = 'checked_in')`,
    [eventId],
  );
  return { issued: n(row?.issued), entered: n(row?.entered) };
}

interface Tallies {
  /** Los canjes que no son premio, en el orden de la base. */
  benefits: LiveBenefit[];
  hasRaffle: boolean;
}

/** La cuenta de cada canje del evento: cuántas personas distintas lo canjearon y cuántas lo tienen asignado. */
async function tallies(eventId: string): Promise<Tallies> {
  const db = getDb();
  const [rows, granted, delivered] = await Promise.all([
    db.all("SELECT id, name, kind, template_key FROM benefits WHERE event_id = ? ORDER BY sort_order, name", [eventId]),
    db.all(
      `SELECT b.id AS id, COUNT(*) AS n FROM pass_benefits pb
       JOIN benefits b ON b.id = pb.benefit_id JOIN passes p ON p.id = pb.pass_id
       WHERE b.event_id = ? AND p.status != 'pending' AND (p.revoked_at IS NULL OR p.status = 'checked_in') GROUP BY b.id`,
      [eventId],
    ),
    db.all(
      `SELECT b.id AS id, COUNT(DISTINCT r.pass_id) AS n FROM redemptions r JOIN benefits b ON b.id = r.benefit_id
       WHERE r.event_id = ? AND r.duplicate = FALSE GROUP BY b.id`,
      [eventId],
    ),
  ]);
  const countsOf = (list: typeof granted) => new Map(list.map((r) => [String(r.id), n(r.n)]));
  const [grantedOf, deliveredOf] = [countsOf(granted), countsOf(delivered)];
  const isPrize = (kind: unknown) => kind === "prize";
  return {
    benefits: rows
      .filter((r) => !isPrize(r.kind))
      .map((r) => ({
        id: String(r.id),
        name: String(r.name),
        kind: r.kind === "lunch" || r.kind === "merch" ? r.kind : "other",
        templateKey: textOrNull(r.template_key),
        delivered: deliveredOf.get(String(r.id)) ?? 0,
        granted: grantedOf.get(String(r.id)) ?? 0,
      })),
    hasRaffle: rows.some((r) => isPrize(r.kind) && isRafflePrize({ kind: "prize", templateKey: textOrNull(r.template_key) })),
  };
}

/** El resumen por tipo (lunch, merch), sumando lo de cada canje: el mismo número que se contaba a mano por tipo. */
function porTipo(tallies: LiveBenefit[], kind: "lunch" | "merch"): LiveTally {
  return tallies
    .filter((b) => b.kind === kind)
    .reduce((a, b) => ({ delivered: a.delivered + b.delivered, granted: a.granted + b.granted }), { delivered: 0, granted: 0 });
}

async function countCompletedRoutes(eventId: string, target: number): Promise<number> {
  const row = await getDb().one(
    `SELECT COUNT(*) AS n FROM
       (SELECT pass_id FROM stand_visits WHERE event_id = ? GROUP BY pass_id HAVING COUNT(*) >= ?) AS done`,
    [eventId, target],
  );
  return n(row?.n);
}

async function routeState(eventId: string, rankingSize: number): Promise<LiveState["route"]> {
  const [stands, goal] = await Promise.all([listStands(eventId), getRouteGoal(eventId)]);
  const target = effectiveTarget(goal, stands.length);
  const [completed, ranking] = await Promise.all([target === null ? 0 : countCompletedRoutes(eventId, target), routeRanking(eventId, target, rankingSize)]);
  return { enabled: stands.length > 0, target, standCount: stands.length, completed, ranking };
}

/** Todo lo que muestra la pantalla en vivo, leído ahora. Casi todo son conteos. A quien mira se le contesta con liveStateFor (vivo/compartida.ts). */
export async function getLiveState(event: EventRecord, rankingSize = LIVE_RANKING_SIZE): Promise<LiveState> {
  const [passes, { benefits, hasRaffle }, route, eligible, frozen] = await Promise.all([
    countPasses(event.id),
    tallies(event.id),
    routeState(event.id, rankingSize),
    countRaffleParticipants(event.id, "attendees"),
    getFrozenRaffle(event.id),
  ]);
  const raffle = hasRaffle || frozen ? { eligible: frozen?.total ?? eligible, frozen: frozen !== null } : null;
  const { slug, name, startsAt, endsAt, timezone, place } = event;
  const [world, dressed] = await Promise.all([
    worldState(event, { ...passes, served: benefits, raffle }),
    event.published && passes.entered ? recentCharacters(event.id) : null,
  ]);
  return {
    generatedAt: new Date().toISOString(),
    event: { slug, name, startsAt, endsAt, timezone, place },
    ...passes,
    capacity: event.capacity,
    lunch: porTipo(benefits, "lunch"),
    merch: porTipo(benefits, "merch"),
    benefits,
    route,
    raffle: { eligible, frozen },
    world,
    ...dressed,
  };
}
