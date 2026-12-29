// Los datos del informe para quien auspicia, leídos en el momento: números, nunca personas. Los usan /informe/<enlace>, para quien lo
// recibe, y la página del panel, para quien organiza (components/report). El PDF largo del evento sale de ../informe.ts.
import type { CountedBenefit } from "../../components/report/report-view.ts";
import { defaultLook } from "../../world/templates.ts";
import type { WorldLook } from "../../world/types.ts";
import type { SalesTally } from "../cobros/tablas.ts";
import { salesTotal } from "../cobros/ventas.ts";
import { eventCover } from "../evento/tapa.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { contractBenefits, getSponsorReport, type ContractBenefit } from "../panel.ts";
import { eventPoolNumbers, type EventPoolNumbers } from "../presencia/pozo-evento.ts";
import { getRepo, type EventRecord } from "../repo.ts";
import { getEventStandsReport, listStands } from "../stands.ts";

export interface ReportContract {
  /** Dónde lo ve cualquiera, en un explorador que no es de Rumbo. */
  url: string;
  /** Los tipos de entrada que viven en ese contrato. */
  tickets: string;
  /** Con qué número se canjea cada beneficio ahí. */
  benefits: ContractBenefit[];
}

export interface SponsorReportData {
  event: EventRecord;
  look: WorldLook;
  /** El corte: de cuándo son estos números. */
  generatedAt: string;
  signedUp: number;
  cameIn: number;
  benefits: CountedBenefit[];
  headlineId: string | null;
  tickets: Array<{ id: string; name: string; issued: number }>;
  /** Cuántas veces alguien quiso entrar o retirar algo de nuevo, y no pasó. */
  repeats: number;
  stands: Array<{ id: string; name: string; visits: number }>;
  /** Lo que se vendió entre todos los stands: solo el total. Null si no se vendió nada. */
  sales: SalesTally | null;
  /** El auspicio que paga por persona, o null si el evento no tiene. */
  pool: EventPoolNumbers | null;
  contracts: ReportContract[];
}

export async function readSponsorReport(event: EventRecord): Promise<SponsorReportData> {
  const repo = getRepo();
  const [report, ticketTypes, pool, cover, stands, sales] = await Promise.all([
    getSponsorReport(event, repo),
    repo.listTicketTypes(event.id),
    eventPoolNumbers(event.id),
    eventCover(event),
    listStands(event.id).then(async (all) => (all.length > 0 ? (await getEventStandsReport(event, repo)).stands : [])),
    salesTotal(event.id),
  ]);
  // Cada tipo de entrada tiene su contrato; los que comparten uno van en el mismo enlace.
  const byContract = Map.groupBy(ticketTypes.filter((ticket) => ticket.contractId !== null), (ticket) => ticket.contractId as string);
  const contracts = await Promise.all(
    [...byContract].map(async ([id, tickets]) => ({
      url: explorerUrl(reportNetwork(), "contract", id),
      tickets: tickets.map((ticket) => ticket.name).join(", "),
      benefits: await contractBenefits(tickets, repo),
    })),
  );
  return {
    event,
    look: cover?.look ?? defaultLook(null),
    generatedAt: report.generatedAt,
    signedUp: report.issued,
    cameIn: report.checkedIn,
    benefits: report.benefits,
    headlineId: report.headline?.id ?? null,
    tickets: report.ticketTypes,
    repeats: report.duplicatesRejected,
    stands: stands.map(({ standId, name, visits }) => ({ id: standId, name, visits })),
    sales,
    pool,
    contracts,
  };
}
