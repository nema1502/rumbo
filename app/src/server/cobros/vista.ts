// Lo que muestra /pagar/<código> antes de saber quién la abrió: a quién se le paga y qué se lleva. Cuando la cuenta ya no
// espera, solo en qué quedó: lo que compró alguien lo ve esa persona, con su credencial (pagar.ts, lookAtCharge).
import type { ChargeItem, ChargePhase } from "../../lib/cobros/reglas.ts";
import { phaseOf } from "../../lib/cobros/reglas.ts";
import { isPublicKind } from "../../lib/credential-kinds.ts";
import { isListOnly } from "../evento/por-lista.ts";
import { getRepo, type EventRecord } from "../repo.ts";
import { getStand } from "../stands.ts";
import { currentCharge } from "./pagar.ts";

export interface BillView {
  code: string;
  phase: ChargePhase;
  expiresAt: string;
  stand: { name: string; logoUrl: string | null };
  event: { name: string; slug: string };
  /** Dónde se saca la credencial. Null: a ese evento se entra solo por lista. */
  signUp: string | null;
  /** Solo mientras espera que la paguen. */
  bill: { items: ChargeItem[]; cents: number } | null;
}

/** Con una sola entrada gratis se va derecho a inscribirse: quien tiene fila adelante no tiene nada que elegir. */
async function signUpPath(event: EventRecord): Promise<string | null> {
  if (isListOnly(event)) return null;
  const page = `/e/${encodeURIComponent(event.slug)}`;
  const free = (await getRepo().listTicketTypes(event.id)).filter((t) => isPublicKind(t.credentialKind) && t.priceUsdc === 0);
  return free.length === 1 ? `${page}/inscripcion?entrada=${encodeURIComponent(free[0]!.id)}` : page;
}

export async function viewBill(code: string): Promise<BillView | null> {
  const charge = await currentCharge(code);
  if (!charge) return null;
  const [stand, event] = await Promise.all([getStand(charge.standId), getRepo().getEventById(charge.eventId)]);
  if (!stand || !event) return null;
  const phase = phaseOf(charge);
  return {
    code,
    phase,
    expiresAt: charge.expiresAt,
    stand: { name: stand.name, logoUrl: stand.logoUrl },
    event: { name: event.name, slug: event.slug },
    signUp: await signUpPath(event),
    bill: phase === "open" || phase === "seen" ? { items: charge.items, cents: charge.cents } : null,
  };
}
