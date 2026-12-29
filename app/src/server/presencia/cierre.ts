// Cierre manual del pozo de prueba. No hace falta la llave de quien auspicia:
// el contrato paga lo pendiente y devuelve el resto a la cuenta que depositó.
import { BUSY, tryExclusive } from "../compartido.ts";
import { readPool } from "../pozo.ts";
import { ContractError } from "../stellar.ts";
import { phoneNetwork } from "./celular/red.ts";
import { sponsorshipState, type SponsorshipState } from "./pozo-evento.ts";
import { getEventGate, getEventPool, isOpen } from "./tablas.ts";

const TOO_EARLY = 205;
export type CloseResult = { ok: true; state: SponsorshipState } | { ok: false; error: "no_gate" | "no_pool" | "sponsor" | "busy" | "too_early" | "network" };

export async function closeTestPool(eventId: string): Promise<CloseResult> {
  try {
    const result = await tryExclusive(`pool:${eventId}`, () => closeLocked(eventId));
    return result === BUSY ? { ok: false, error: "busy" } : result;
  } catch {
    return { ok: false, error: "network" };
  }
}

async function closeLocked(eventId: string): Promise<CloseResult> {
  const [gate, pool] = await Promise.all([getEventGate(eventId), getEventPool(eventId)]);
  if (!gate?.contractId || !gate.poolContract || !gate.closesAt) return { ok: false, error: "no_gate" };
  if (!isOpen(pool)) return { ok: false, error: "no_pool" };
  if (pool.heldBy !== "server") return { ok: false, error: "sponsor" };
  const view = await readPool(gate.poolContract, String(pool.poolId));
  if (!view || view.gate !== gate.contractId || view.station !== pool.station || view.sponsor !== pool.sponsor) return { ok: false, error: "network" };
  if (!view.closed) {
    // La red cuenta segundos enteros. El margen depende de la puerta, no de la versión actual de la app.
    const now = Math.floor(Date.now() / 1000) * 1000;
    if (!(now > Date.parse(gate.closesAt) && now > Date.parse(view.closesAt))) return { ok: false, error: "too_early" };
    try {
      await phoneNetwork().close(gate.poolContract, pool.poolId);
    } catch (error) {
      if (error instanceof ContractError && error.rawCode === TOO_EARLY) return { ok: false, error: "too_early" };
      // Alguien pudo cerrarlo a la vez (206), o perderse la respuesta. Lo decide la lectura de abajo.
    }
  }
  const state = await sponsorshipState(eventId);
  return state?.numbers?.closed ? { ok: true, state } : { ok: false, error: "network" };
}
