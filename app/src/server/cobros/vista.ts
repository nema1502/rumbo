// Lo que muestra /pagar/<código> antes de saber quién la abrió: a quién se le paga y qué se lleva. Cuando la cuenta ya no
// espera, solo en qué quedó: lo que compró alguien lo ve esa persona, con su credencial (pagar.ts, lookAtCharge).
import { partOf, type DayPart } from "../../components/scene/hour.ts";
import type { ChargeItem, ChargePhase } from "../../lib/cobros/reglas.ts";
import { phaseOf } from "../../lib/cobros/reglas.ts";
import { isPublicKind } from "../../lib/credential-kinds.ts";
import { getTemplate } from "../../lib/plantillas.ts";
import { hourIn } from "../../world/clock.ts";
import { defaultLook } from "../../world/templates.ts";
import type { WorldLook } from "../../world/types.ts";
import { isListOnly } from "../evento/por-lista.ts";
import { describeForLog } from "../log.ts";
import { getRepo, type EventRecord } from "../repo.ts";
import { getStand } from "../stands.ts";
import { eventWorld } from "../world/event-world.ts";
import { currentCharge } from "./pagar.ts";

/** Dónde está el stand: los colores de su evento, y la luz de la hora en su ciudad. */
export interface FairPlace {
  look: WorldLook;
  tone: DayPart;
}

/** Es un adorno: si la isla del evento no se pudo leer, sale con los colores de su plantilla. */
export async function fairPlace(event: EventRecord): Promise<FairPlace> {
  let look = defaultLook(getTemplate(event.template)?.id ?? null);
  try {
    ({ look } = await eventWorld(event));
  } catch (error) {
    console.warn(`[cobros] No se pudo leer la isla: ${describeForLog(error)}`);
  }
  return { look, tone: partOf(hourIn(Date.now(), event.timezone)) };
}

export interface BillView {
  code: string;
  phase: ChargePhase;
  expiresAt: string;
  stand: { name: string; logoUrl: string | null };
  event: { name: string; slug: string };
  place: FairPlace;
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
  const [signUp, place] = await Promise.all([signUpPath(event), fairPlace(event)]);
  return {
    code,
    phase,
    expiresAt: charge.expiresAt,
    stand: { name: stand.name, logoUrl: stand.logoUrl },
    event: { name: event.name, slug: event.slug },
    place,
    signUp,
    bill: phase === "open" || phase === "seen" ? { items: charge.items, cents: charge.cents } : null,
  };
}
