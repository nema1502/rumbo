// Lo que dicen los números de al lado de la isla. Cada uno sube cuando se ve lo suyo, y no todo tarda lo mismo: la moneda de
// la fuente puede caer antes de que esa persona termine de cruzar el puente. Acá se cuida que no se contradigan.
import { sponsorWith } from "../../../world/totals.ts";
import type { WorldState } from "../../../world/types.ts";

/** Ni el auspicio cuenta a alguien que todavía no se vio entrar, ni participa del sorteo. */
export function agreeing(shown: WorldState): WorldState {
  const { entered, sponsor, raffle } = shown;
  return {
    ...shown,
    sponsor: sponsor && sponsor.counted > entered ? sponsorWith(sponsor, entered) : sponsor,
    raffle: raffle && !raffle.frozen ? { ...raffle, eligible: Math.min(raffle.eligible, entered) } : raffle,
  };
}
