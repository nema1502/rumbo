// Cómo se le contesta al celular de quien auspicia: siempre con el estado en que quedó y, si algo falló, con por qué. Lo comparten el
// juego y quien auspicia un evento de verdad.
import { isOwner } from "../../../lib/sponsor/ownership.ts";
import type { Deal, SponsorAnswer, SponsorCaller, SponsorError } from "../../../lib/sponsor/types.ts";
import { sponsorActions } from "../../limites.ts";
import { describeForLog } from "../../log.ts";
import { ContractError, UsdcUnavailable } from "../../stellar.ts";

/** Un pedido que no puede seguir, con lo que se le dice a la pantalla. */
export class Refused extends Error {
  readonly error: SponsorError;
  constructor(error: SponsorError) {
    super(`No se pudo seguir con el auspicio (${error})`);
    this.name = "Refused";
    this.error = error;
  }
}

/** La cuenta de quien cobra no puede recibir: lo dice el contrato de los pozos. */
const TRANSFER_FAILED = 207;

function explain(error: unknown): SponsorError {
  if (error instanceof Refused) return error.error;
  if (error instanceof UsdcUnavailable) return "usdc";
  return error instanceof ContractError && error.rawCode === TRANSFER_FAILED ? "organizer" : "network";
}

export const STATUS: Record<SponsorError, number> = { bad_request: 400, signature: 403, closed: 404, taken: 409, changed: 409, busy: 409, not_read: 409, organizer: 409, too_many: 429, full_today: 429, usdc: 502, network: 502 };

/** Quien pide, si la cuenta es suya. `isLooking`: mirar no gasta de su tope. */
export async function callerOf(caller: Partial<SponsorCaller>, deal: Deal, isLooking: boolean): Promise<string> {
  const { account, proof } = caller;
  if (typeof account !== "string" || !(await isOwner(account, proof, deal.gate))) throw new Refused("signature");
  if (!isLooking && (await sponsorActions().take(account)) > 0) throw new Refused("too_many");
  return account;
}

/** Corre un paso y arma la respuesta. Nunca lanza: lo que falla queda en `error`, y en el registro si es nuestro. */
export async function answering<State, Extra extends object>(what: string, extra: Extra, work: (answer: SponsorAnswer<State> & Extra) => Promise<void>): Promise<SponsorAnswer<State> & Extra> {
  const answer: SponsorAnswer<State> & Extra = { state: null, deal: null, sign: [], now: 0, ...extra };
  try {
    await work(answer);
  } catch (error) {
    answer.error = explain(error);
    if (!(error instanceof Refused)) console.warn(`[auspicio] ${what}: ${describeForLog(error)}`);
  }
  answer.now = Date.now();
  return answer;
}
