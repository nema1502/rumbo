// El resultado de la votación, contado en faroles: una columna por opción. Una hackatón puede votar entre treinta equipos,
// y treinta columnas no se leen: van las más votadas, y los demás faroles se quedan en el cielo.
import type { WorldVote } from "../../types.ts";

export type Option = NonNullable<WorldVote["results"]>[number];

export interface ColumnPlan {
  options: Option[];
  /** Cuántos faroles lleva cada columna. Es uno por voto, salvo que haya más votos que faroles. */
  lanterns: number[];
  /** Cuántos entran en cada fila de una columna, y a cuánto está una columna de la otra. */
  perRow: number;
  spacing: number;
}

const MAX_COLUMNS = 5;
/** Lo que ocupa un farol en la columna, a lo ancho. */
export const LANTERN_WIDTH = 0.66;
const MIN_SPACING = 7.6;
/** Entre la primera y la última: más ancho, no entra en la pantalla. */
const MAX_SPAN = 26;

/** Cuanto más alta la columna más votada, más faroles por fila. */
function perRowFor(tallest: number): number {
  if (tallest > 60) return 8;
  return tallest > 24 ? 6 : 4;
}

export function planColumns(results: readonly Option[], available: number): ColumnPlan {
  const options = results.length > MAX_COLUMNS ? [...results].sort((a, b) => b.votes - a.votes).slice(0, MAX_COLUMNS) : [...results];
  const total = results.reduce((sum, { votes }) => sum + votes, 0);
  const share = Math.min(1, available / Math.max(1, total));
  const perRow = perRowFor(Math.max(0, ...options.map(({ votes }) => votes)));
  const roomy = Math.max(MIN_SPACING, perRow * LANTERN_WIDTH + 2);
  return {
    options,
    lanterns: options.map(({ votes }) => Math.round(votes * share)),
    perRow,
    spacing: Math.min(roomy, MAX_SPAN / Math.max(1, options.length - 1)),
  };
}
