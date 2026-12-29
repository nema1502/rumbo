// In English: which screen each phone shows, decided apart from how it is drawn.
//
// Qué muestra cada celular, separado de cómo se dibuja. La regla que manda: mientras no se sepa cómo terminó un pago, no se
// dice que no se cobró, y tampoco que sí.
import type { ChargePhase } from "./reglas.ts";

/**
 * El celular de quien leyó el QR.
 *   looking: buscando su credencial   ready: puede pagar   no_pass: le falta la credencial de este evento
 *   choose: en este celular hay más de una, y falta decir quién paga
 *   paying: su pago salió             waiting: se cortó, y todavía no se sabe
 *   paid: su comprobante              taken: la pagó, o la está pagando, otra persona
 *   closed: está paga, y ya se borraron los datos de quien la pagó. Puede ser quien mira: no se le dice que fue otra persona
 *   expired, cancelled, gone: esa cuenta ya no sirve
 */
export type PayScreen = "looking" | "ready" | "choose" | "no_pass" | "paying" | "waiting" | "paid" | "taken" | "closed" | "expired" | "cancelled" | "gone";

/** Al abrir la página, o al volver a mirar: lo que contestó el servidor sobre las credenciales de este celular. */
export function screenOf(look: { phase: ChargePhase; passId: string | null; choose: readonly string[]; mine: boolean; forgotten?: boolean; receipt: unknown }): PayScreen {
  if (look.receipt) return "paid";
  if (look.phase === "paying") return look.mine || look.forgotten ? "paying" : "taken";
  if (look.phase === "paid") return look.forgotten ? "closed" : "taken";
  if (look.phase === "expired" || look.phase === "cancelled") return look.phase;
  if (look.passId) return "ready";
  return look.choose.length > 0 ? "choose" : "no_pass";
}

/** Antes de preguntar nada: una cuenta que ya venció se dice enseguida; una paga puede ser de este mismo celular. */
export function firstScreen(phase: ChargePhase | null): PayScreen {
  if (phase === null) return "gone";
  return phase === "expired" || phase === "cancelled" ? phase : "looking";
}

/** Por qué no se cobró, cuando es seguro que no se cobró: se dice y se puede volver a tocar. */
export type PayProblem = "network" | "no_usdc" | "blocked";

/** Lo que contestó el pedido de pagar. `null` es que no contestó nada: la señal se cortó. */
export function afterPay(error: string | null): { screen: PayScreen; problem?: PayProblem } {
  switch (error) {
    case "network":
    case "no_usdc":
    case "blocked":
      return { screen: "ready", problem: error };
    case "no_pass":
      return { screen: "no_pass" };
    case "taken":
    case "expired":
    case "cancelled":
      return { screen: error };
    case "not_found":
      return { screen: "gone" };
    default:
      // Sin respuesta, o "pending": puede haber salido. Se vuelve a pedir lo mismo, que no cobra dos veces.
      return { screen: "waiting" };
  }
}

/** Cuánto se espera para volver a pedir algo que no contestó: enseguida las primeras veces, y después con calma. */
export const retryIn = (attempt: number): number => Math.min(1000 * 1.6 ** attempt, 8000);

/** Lo que falta para que venza una cuenta, en segundos, solo cuando ya conviene decirlo. Null antes de eso. */
export function secondsLeft(expiresAt: string, now: number): number | null {
  const left = Math.ceil((Date.parse(expiresAt) - now) / 1000);
  return left > 0 && left <= 60 ? left : null;
}
