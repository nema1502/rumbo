// Los datos del informe del evento que se imprime (app/informes): los números del panel, la llegada por
// hora, los contratos y una muestra de las transacciones de las credenciales, de entrada y de los canjes.
// Números y identificadores públicos, nunca personas: nada de nombres ni de correos. Lo usan
// scripts/informe.mjs, scripts/paquete-embajadores.mjs y, sumado entre eventos, scripts/pagina-publica.mjs;
// el JSON que devuelve es el mismo que acepta `--datos`.
import { getDb } from "./base/index.ts";
import { prizesToEarn } from "./evento/incluye.ts";
import { reportNetwork, type ReportNetwork } from "./explorador.ts";
import { getLastChainSync, getPanelState } from "./panel.ts";
import { getRepo, type BenefitKind, type EventRecord, type Repo } from "./repo.ts";
import { getEventStandsReport } from "./stands.ts";

export const REPORT_VERSION = 1;
/** Cuántas transacciones de entrada van en la muestra del informe. */
export const REPORT_TX_SAMPLE = 10;
/** Más de esto, la llegada por hora no entra en una página: el informe no la dibuja. */
export const REPORT_MAX_ARRIVAL_HOURS = 16;

export interface EventReportData {
  version: typeof REPORT_VERSION;
  /** Un ejemplo con datos ficticios: el informe lo dice en cada página y no muestra transacciones. */
  example?: boolean;
  /** El corte de los datos (ISO 8601). */
  generatedAt: string;
  network: ReportNetwork;
  event: {
    slug: string;
    name: string;
    /** Quien organiza: la comunidad. */
    community: string;
    startsAt: string;
    endsAt: string | null;
    timezone: string;
    place: string;
    venue: string | null;
    capacity: number | null;
  };
  /** Credenciales emitidas: quienes se inscribieron (gratis) o pagaron su entrada. */
  issued: number;
  /** Inscripciones que no terminaron (el pago no llegó). No cuentan como inscritos. */
  pending: number;
  /** Quienes entraron: cada entrada la marcó la puerta en el contrato, una vez por persona. */
  checkedIn: number;
  /** Intentos de entrar o canjear otra vez que se rechazaron. */
  duplicates: { checkIns: number; redemptions: number };
  /** Entradas y canjes que un escáner registró y todavía no llegaron al contrato: no cuentan hasta que lleguen. */
  pendingSync?: number;
  /**
   * Quienes entraron con una credencial de asistente: la cuenta que vale para el programa de embajadores de
   * Stellar, que no cuenta a oradores, mentoría, jurado, voluntariado, organización ni auspiciantes. Los informes
   * viejos no lo traen: se toma `checkedIn`.
   */
  verifiedAttendees?: number;
  ticketTypes: Array<{ name: string; priceUsdc: number; issued: number }>;
  /** `earned`: un premio que no se sorteó, porque se dio a mano, a un equipo o por completar la ruta de stands. Los informes viejos no lo dicen. */
  benefits: Array<{ name: string; kind: BenefitKind; granted: number; redeemed: number; duplicates: number; earned?: boolean }>;
  /** Entradas por hora, en la hora del evento ("09:00"). Vacío si no hay horas o no entran en la página. */
  arrivals: Array<{ hour: string; count: number }>;
  /** Los contratos rumbo-pass del evento, con los tipos de entrada que viven en cada uno. */
  contracts: Array<{ id: string; label: string }>;
  /** Las transacciones de entrada que el espejo guarda: cuántas hay y una muestra, en orden de llegada. */
  checkInTxs: { recorded: number; sample: Array<{ hash: string; at: string }> };
  /** Lo mismo con las transacciones que inscribieron cada credencial (register o buy). Los informes viejos no lo traen. */
  issueTxs?: { recorded: number; sample: Array<{ hash: string; at: string }> };
  /** Lo mismo con las transacciones de los canjes que llegaron al contrato, sin los dobles. Los informes viejos no lo traen. */
  redemptionTxs?: { recorded: number; sample: Array<{ hash: string; at: string }> };
  /** El último contraste del panel con la cadena: cuántas entradas contó el contrato, si se pudo leer entero. */
  chainCheck: { at: string; checkedIn: number } | null;
  /** Lo que informa quien organiza: los minutos de contenido de Stellar de la agenda. */
  stellarMinutes: number | null;
  /** Lo que informa quien organiza: el gasto en comida, en dólares. */
  foodSpendUsd: number | null;
  /**
   * Quien auspicia: su nombre, su beneficio (el nombre de uno del catálogo), cuántos contactos aceptaron compartirse y
   * las visitas a su stand. Si el nombre es el de un stand, los números salen de ahí (stands.ts); si no, los pasa quien
   * organiza por la línea de comandos.
   */
  sponsor: { name: string; benefit: string | null; contactsShared: number | null; visits?: number | null } | null;
  /** El sorteo comprobable: el enlace a su comprobante, el que quien organiza anotó con el ganador en el panel. */
  raffle: { proofUrl: string | null; sha256?: string } | null;
  /** Los stands de quienes auspician (src/server/stands.ts: getEventStandsReport), solo números. Vacío si el evento no tiene. */
  stands?: ReportStand[];
  /** La ruta de stands: la meta, cuántas personas participaron y cuántas la completaron. Null sin stands. */
  route?: { target: number | null; standCount: number; participants: number; completed: number; prize: { name: string; granted: number; redeemed: number } | null } | null;
}

/** Un auspiciante en el informe: visitas verificadas, contactos que aceptaron, ruta completada y los canjes de su beneficio. Nunca quiénes. */
export interface ReportStand {
  name: string;
  visits: number;
  contactsAccepted: number;
  routeCompleted: number;
  benefit: { name: string; granted: number; redeemed: number } | null;
}

const HOUR_MS = 3_600_000;

/** Las entradas agrupadas por hora, en la zona del evento, sin huecos entre la de antes y la de después. */
export function arrivalsByHour(times: string[], timeZone: string, maxHours = REPORT_MAX_ARRIVAL_HOURS): Array<{ hour: string; count: number }> {
  const buckets = new Map<number, number>();
  for (const iso of times) {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) continue;
    const bucket = Math.floor(ms / HOUR_MS);
    buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1);
  }
  if (buckets.size === 0) return [];
  const first = Math.min(...buckets.keys());
  const last = Math.max(...buckets.keys());
  if (last - first + 1 > maxHours) return [];
  const label = new Intl.DateTimeFormat("es-BO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
  const out: Array<{ hour: string; count: number }> = [];
  for (let b = first; b <= last; b++) out.push({ hour: label.format(new Date(b * HOUR_MS)), count: buckets.get(b) ?? 0 });
  return out;
}

/** Los datos del informe de un evento, leídos del espejo con el mismo código que usa el panel. */
export async function buildEventReportData(event: EventRecord, repo: Repo = getRepo()): Promise<EventReportData> {
  const [state, ticketTypes, checkIns, passes, redemptions] = await Promise.all([
    getPanelState(event, repo),
    repo.listTicketTypes(event.id),
    repo.listCheckIns(event.id),
    repo.listPasses(event.id),
    repo.listRedemptions(event.id),
  ]);
  const network = reportNetwork();

  // La primera entrada de cada pase que entró (las dobles no cuentan).
  const checkedIn = new Set(state.passes.filter((p) => p.status === "checked_in").map((p) => p.id));
  const firstEntry = new Map<string, { at: string; hash: string | null; synced: boolean }>();
  for (const c of [...checkIns].sort((a, b) => a.scannedAt.localeCompare(b.scannedAt))) {
    if (c.duplicate || !checkedIn.has(c.passId) || firstEntry.has(c.passId)) continue;
    firstEntry.set(c.passId, { at: c.scannedAt, hash: c.txHash, synced: c.synced });
  }
  // Si el pase entró pero el espejo no tiene su registro (lo trajo el contraste con la cadena), vale la hora del pase.
  const times = passes
    .filter((p) => checkedIn.has(p.id))
    .map((p) => firstEntry.get(p.id)?.at ?? p.checkedInAt ?? p.activatedAt ?? p.createdAt);
  const withTx = [...firstEntry.values()].filter((e) => e.synced && e.hash).sort((a, b) => a.at.localeCompare(b.at));
  // Las credenciales que la cadena inscribió (las pendientes no cuentan) y los canjes que llegaron al contrato.
  const issueTxs = passes
    .filter((p) => p.status !== "pending" && p.txHash)
    .map((p) => ({ hash: p.txHash as string, at: p.activatedAt ?? p.createdAt }))
    .sort((a, b) => a.at.localeCompare(b.at));
  const redemptionTxs = redemptions
    .filter((r) => r.synced && !r.duplicate && r.txHash)
    .map((r) => ({ hash: r.txHash as string, at: r.scannedAt }))
    .sort((a, b) => a.at.localeCompare(b.at));

  const contractIds = [...new Set([...ticketTypes.map((t) => t.contractId ?? event.contractId), event.contractId].filter((c): c is string => Boolean(c)))];
  const contracts = contractIds.map((id) => ({
    id,
    label: ticketTypes.filter((t) => (t.contractId ?? event.contractId) === id).map((t) => t.name).join(", "),
  }));

  const sync = await getLastChainSync(event.id);
  const chainCheck =
    sync && sync.contracts.length > 0 && sync.contracts.every((c) => c.error === null)
      ? { at: sync.syncedAt, checkedIn: sync.contracts.reduce((acc, c) => acc + c.checkedIn, 0) }
      : null;

  // Los stands y la ruta, de donde salen también los números del auspiciante: siempre agregados.
  const standsReport = await getEventStandsReport(event, repo);
  const stands: ReportStand[] = standsReport.stands.map((s) => ({
    name: s.name,
    visits: s.visits,
    contactsAccepted: s.contactsAccepted,
    routeCompleted: s.routeCompleted,
    benefit: s.benefit ? { name: s.benefit.name, granted: s.benefit.granted, redeemed: s.benefit.redeemed } : null,
  }));
  const route =
    stands.length > 0
      ? {
          target: standsReport.route.target,
          standCount: standsReport.route.standCount,
          participants: standsReport.route.participants,
          completed: standsReport.route.completed,
          prize: standsReport.route.prize ? { name: standsReport.route.prize.name, granted: standsReport.route.prize.granted, redeemed: standsReport.route.prize.redeemed } : null,
        }
      : null;

  // El comprobante del sorteo: el que anotó quien organiza con el último ganador (src/server/sorteo.ts).
  const winner = state.raffle?.winners.at(-1);
  const proofUrl = winner?.proofUrl ?? null;
  const earned = await prizesToEarn(await repo.listBenefits(event.id));
  const raffle: EventReportData["raffle"] = proofUrl || state.benefits.some((b) => b.kind === "prize" && b.granted > 0 && !earned.has(b.id)) ? { proofUrl } : null;
  if (raffle && state.raffle && winner) {
    // La misma fila que eligió el panel, aun si dos ganadores comparten hora o comprobante. Va entera porque, hasta que se aplique la
    // migración 042, la columna de la huella no está: el informe sale igual, sin ella.
    const row = await getDb().one("SELECT * FROM raffle_winners WHERE benefit_id = ? AND pass_id = ?", [state.raffle.prize.id, winner.passId]);
    if (row?.list_sha256) raffle.sha256 = String(row.list_sha256);
  }

  const e = state.event;
  return {
    version: REPORT_VERSION,
    generatedAt: state.generatedAt,
    network,
    event: { slug: e.slug, name: e.name, community: e.organizerName, startsAt: e.startsAt, endsAt: e.endsAt, timezone: e.timezone, place: e.place, venue: e.venue, capacity: e.capacity },
    issued: state.counters.issued,
    pending: state.counters.pending,
    checkedIn: state.counters.checkedIn,
    verifiedAttendees: state.passes.filter((p) => p.status === "checked_in" && p.kind === "attendee").length,
    duplicates: {
      checkIns: state.duplicates.filter((d) => d.kind === "checkin").length,
      redemptions: state.duplicates.filter((d) => d.kind === "redemption").length,
    },
    pendingSync: state.pendingSync,
    ticketTypes: state.ticketTypes.map((t) => ({ name: t.name, priceUsdc: t.priceUsdc, issued: t.issued })),
    benefits: state.benefits.map((b) => ({ name: b.name, kind: b.kind, granted: b.granted, redeemed: b.redeemed, duplicates: b.duplicates, ...(earned.has(b.id) && { earned: true }) })),
    arrivals: arrivalsByHour(times, event.timezone),
    contracts,
    checkInTxs: { recorded: withTx.length, sample: withTx.slice(0, REPORT_TX_SAMPLE).map((e) => ({ hash: e.hash as string, at: e.at })) },
    issueTxs: { recorded: issueTxs.length, sample: issueTxs.slice(0, REPORT_TX_SAMPLE) },
    redemptionTxs: { recorded: redemptionTxs.length, sample: redemptionTxs.slice(0, REPORT_TX_SAMPLE) },
    chainCheck,
    stellarMinutes: null,
    foodSpendUsd: null,
    sponsor: null,
    raffle,
    stands,
    route,
  };
}
