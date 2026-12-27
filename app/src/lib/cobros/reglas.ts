// In English: the rules of a booth's bill, shared by the server and by both phones. How much it can be, how long it lasts,
// and which phase it is in.
//
// Las reglas de lo que cobra un stand, para el servidor y los dos celulares: cuánto puede ser, cuánto dura y en qué
// anda. Los montos van siempre en centavos enteros: con decimales, sumar tres veces 0,1 ya no da 0,3.

/** Lo que entra en la mesa de un stand sin tener que buscar. */
export const MAX_PRODUCTS = 12;
export const PRODUCT_NAME_MAX = 24;
/** Cuántos de lo mismo entran en una cuenta. */
export const MAX_QTY = 99;
/** Lo más que puede ser una cuenta: 500 dólares de prueba. Un dedo que se queda en el cero no cobra una fortuna. */
export const MAX_CHARGE_CENTS = 50_000;
/** Cuánto espera una cuenta a que la paguen. Alcanza para inscribirse y volver, y no deja un QR viejo dando vueltas. */
export const CHARGE_TTL_MS = 5 * 60_000;

/** Cincuenta bits al azar: corto para que el QR se lea de lejos, y nadie da con uno probando en cinco minutos. */
export const CHARGE_CODE_LENGTH = 10;
const CHARGE_CODE_RE = /^[A-Z2-7]{10}$/;
export const isChargeCode = (value: unknown): value is string => typeof value === "string" && CHARGE_CODE_RE.test(value);

/** El código como llega en la dirección: quien lo escribe a mano lo hace en minúsculas. Null si no es uno. */
export function parseChargeCode(value: unknown): string | null {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return isChargeCode(code) ? code : null;
}

/** La cabecera con la ficha de una caja ya abierta (server/cobros/pedido.ts). */
export const TICKET_HEADER = "x-rumbo-caja";

/** Un monto que se puede cobrar: centavos enteros, más que cero y hasta el tope. */
export const isChargeAmount = (cents: unknown): cents is number => typeof cents === "number" && Number.isInteger(cents) && cents > 0 && cents <= MAX_CHARGE_CENTS;

/** Lo que se guarda de una cuenta. "paying": alguien la tomó y su pago ya salió, o está por salir. */
export type ChargeStatus = "open" | "paying" | "paid" | "cancelled";

/** Lo que ven los dos celulares. "seen": alguien la tiene abierta en su celular y todavía no contestó. */
export type ChargePhase = "open" | "seen" | "paying" | "paid" | "cancelled" | "expired";

/** Una cuenta que alguien ya está pagando no vence: su pago puede entrar un segundo después de la hora. */
export function phaseOf(charge: { status: ChargeStatus; seenAt: string | null; expiresAt: string }, now: number = Date.now()): ChargePhase {
  if (charge.status !== "open") return charge.status;
  if (Date.parse(charge.expiresAt) <= now) return "expired";
  return charge.seenAt ? "seen" : "open";
}

/** Si ya no va a cambiar: no hace falta seguir preguntando. */
export const isSettled = (phase: ChargePhase): boolean => phase === "paid" || phase === "cancelled" || phase === "expired";

/** Cuántos colores de pegatina hay (components/cobros/pegatinas.css). */
export const TONES = 6;

/** Un producto de la mesa del stand. `tone`: el color de su pegatina, que no cambia aunque se saque otra. */
export interface Product {
  id: string;
  name: string;
  cents: number;
  tone: number;
}

/** Una línea de la cuenta, con el precio de ese momento: si después cambia, lo vendido queda como fue. Sin nombre es un monto suelto. */
export interface ChargeItem {
  name: string | null;
  cents: number;
  qty: number;
  tone?: number;
}

export const isTone = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value < TONES;

/** El color menos usado de la mesa, para la próxima pegatina: así dos del mismo quedan lo más lejos posible. */
export function nextTone(used: readonly number[]): number {
  const times = Array.from({ length: TONES }, (_, tone) => used.filter((u) => u === tone).length);
  return times.indexOf(Math.min(...times));
}
