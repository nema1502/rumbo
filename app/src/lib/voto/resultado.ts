// Quién ganó una votación: lo usan la página pública y el panel.
import type { BallotView } from "./tipos.ts";

type Option = BallotView["options"][number];

/** Las opciones de la más votada a la menos votada. Las empatadas quedan en el orden en que se cargaron. */
export function byVotes(options: Option[]): Option[] {
  return [...options].sort((a, b) => b.votes - a.votes);
}

/** La más votada, o todas las que empatan arriba. Vacía si no votó nadie. */
export function winners(options: Option[]): Option[] {
  const max = Math.max(0, ...options.map((o) => o.votes));
  return max === 0 ? [] : options.filter((o) => o.votes === max);
}
