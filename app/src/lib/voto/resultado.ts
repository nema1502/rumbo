// Quién ganó una votación: lo usan la página pública y el panel.
import type { BallotView } from "./tipos.ts";

type Option = BallotView["options"][number];

/** Los votos de una opción. Cero si todavía no se dicen. */
export const votesOf = (option: Option): number => option.votes ?? 0;

/** Las opciones de la más votada a la menos votada. Las empatadas quedan en el orden en que se cargaron. */
export function byVotes(options: Option[]): Option[] {
  return [...options].sort((a, b) => votesOf(b) - votesOf(a));
}

/** La más votada, o todas las que empatan arriba. Vacía si no votó nadie. */
export function winners(options: Option[]): Option[] {
  const max = Math.max(0, ...options.map(votesOf));
  return max === 0 ? [] : options.filter((o) => o.votes === max);
}
