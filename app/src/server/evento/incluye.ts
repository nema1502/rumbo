// Qué incluye cada entrada, como se le promete a quien se inscribe (la página del evento, la inscripción, la API
// pública y el MCP). El premio del sorteo (el que vino con la plantilla) se sortea entre quienes entran: no viene con
// ninguna entrada. Al anotar al ganador (src/server/sorteo.ts) el premio se enlaza al tipo de credencial que ganó, solo
// para que la mesa lo canjee en su contrato; eso no cambia lo que se promete a los demás de ese tipo.
import type { Benefit, TicketType } from "../repo.ts";

/** El premio del sorteo: un premio que vino con la plantilla (como isRafflePrize de src/server/panel.ts). */
const isRafflePrize = (benefit: Pick<Benefit, "kind" | "templateKey">): boolean => benefit.kind === "prize" && benefit.templateKey !== null;

/** Lo que incluye una entrada: sus beneficios enlazados, sin el premio del sorteo. */
export function ticketIncludes<B extends Pick<Benefit, "kind" | "templateKey">>(benefits: readonly B[]): B[] {
  return benefits.filter((benefit) => !isRafflePrize(benefit));
}

/** La nota de un beneficio del evento: se sortea, o viene solo con algunas entradas. */
export type IncludedDetail = { kind: "sorteo" } | { kind: "con"; tickets: TicketType[] };

/**
 * Qué incluye el evento y con qué entrada viene cada cosa (si no viene con todas). Lo que solo trae una credencial
 * del equipo (la polera del voluntariado) no se promete a quien se inscribe; los premios, sí: el que no viene con
 * ninguna entrada se sortea. benefitsByTicket ya viene pasado por ticketIncludes.
 */
export function eventIncludes<B extends Pick<Benefit, "id" | "kind">>(catalog: readonly B[], tickets: readonly TicketType[], benefitsByTicket: ReadonlyMap<string, readonly Pick<Benefit, "id">[]>): { benefit: B; detail: IncludedDetail | null }[] {
  return catalog.flatMap((benefit): { benefit: B; detail: IncludedDetail | null }[] => {
    const withTickets = tickets.filter((ticket) => benefitsByTicket.get(ticket.id)?.some((b) => b.id === benefit.id));
    if (withTickets.length === 0) return benefit.kind === "prize" ? [{ benefit, detail: { kind: "sorteo" } }] : [];
    return [{ benefit, detail: withTickets.length < tickets.length ? { kind: "con", tickets: withTickets } : null }];
  });
}
