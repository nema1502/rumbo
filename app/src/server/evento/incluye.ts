// Qué incluye cada entrada, como se le promete a quien se inscribe (la página del evento, la API pública y el MCP).
// Un premio nunca viene con la entrada. El del sorteo (el que vino con la plantilla) se sortea entre quienes entran; los
// demás se ganan durante el evento. Que un premio esté enlazado a un tipo de credencial solo quiere decir que tiene su
// lugar en ese contrato, para que la mesa lo entregue: no cambia lo que se promete a los demás de ese tipo.
import { getDb, marks } from "../base/index.ts";
import type { Benefit, TicketType } from "../repo.ts";

/** El premio del sorteo: un premio que vino con la plantilla. */
export const isRafflePrize = (benefit: Pick<Benefit, "kind" | "templateKey">): boolean => benefit.kind === "prize" && benefit.templateKey !== null;

/** Lo que incluye una entrada: sus beneficios enlazados, sin los premios. Es lo mismo que le da repo.grantTicketBenefits. */
export function ticketIncludes<B extends Pick<Benefit, "kind">>(benefits: readonly B[]): B[] {
  return benefits.filter((benefit) => benefit.kind !== "prize");
}

/** Los premios que se ganan durante el evento, y no en el sorteo: el de un equipo, el de la ruta de stands, el que se da a mano. */
export async function prizesToEarn(catalog: readonly Pick<Benefit, "id" | "kind" | "templateKey">[]): Promise<ReadonlySet<string>> {
  const ids = catalog.filter((benefit) => benefit.kind === "prize" && !isRafflePrize(benefit)).map(({ id }) => id);
  if (ids.length === 0) return new Set();
  const rows = await getDb().all(
    `SELECT benefit_id AS id FROM ticket_type_benefits WHERE benefit_id IN (${marks(ids)})
     UNION SELECT prize_benefit_id FROM route_goals WHERE prize_benefit_id IN (${marks(ids)})`,
    [...ids, ...ids],
  );
  return new Set(rows.map(({ id }) => String(id)));
}

/** La nota de un beneficio del evento: se sortea, o viene solo con algunas entradas. */
export type IncludedDetail = { kind: "sorteo" } | { kind: "con"; tickets: TicketType[] };

/**
 * Qué incluye el evento y con qué entrada viene cada cosa (si no viene con todas). Lo que solo trae una credencial
 * del equipo (la polera del voluntariado) no se promete a quien se inscribe, y los premios de prizesToEarn tampoco: el
 * único que se anuncia es el que se sortea. benefitsByTicket ya viene pasado por ticketIncludes.
 */
export function eventIncludes<B extends Pick<Benefit, "id" | "kind">>(
  catalog: readonly B[],
  tickets: readonly TicketType[],
  benefitsByTicket: ReadonlyMap<string, readonly Pick<Benefit, "id">[]>,
  toEarn: ReadonlySet<string>,
): { benefit: B; detail: IncludedDetail | null }[] {
  return catalog.flatMap((benefit): { benefit: B; detail: IncludedDetail | null }[] => {
    if (benefit.kind === "prize") return toEarn.has(benefit.id) ? [] : [{ benefit, detail: { kind: "sorteo" } }];
    const withTickets = tickets.filter((ticket) => benefitsByTicket.get(ticket.id)?.some((b) => b.id === benefit.id));
    if (withTickets.length === 0) return [];
    return [{ benefit, detail: withTickets.length < tickets.length ? { kind: "con", tickets: withTickets } : null }];
  });
}
