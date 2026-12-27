// In English: amounts, from cents to what people read, and what each key of the big keypad does.
//
// Los montos: de centavos a como los lee la gente, y lo que hace cada tecla del teclado grande. Se escribe como se dice
// ("12,50"), sin pensar en centavos.
import type { Lang } from "../../i18n/types.ts";
import { MAX_CHARGE_CENTS } from "./reglas.ts";

const LOCALES: Record<Lang, string> = { es: "es-BO", en: "en-US" };

/** "12" o "12,50": los centavos salen solo si hay, y entonces los dos. */
export function moneyText(lang: Lang, cents: number): string {
  const decimals = cents % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat(LOCALES[lang], { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(cents / 100);
}

/** El separador que se ve en la tecla y en lo que se va escribiendo. */
export const decimalMark = (lang: Lang): "," | "." => (lang === "es" ? "," : ".");

export type Key = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "back";

/** Lo escrito, en centavos. Adentro el separador es siempre un punto; vacío es cero. */
export function centsOf(typed: string): number {
  const [whole = "", fraction = ""] = typed.split(".");
  return Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0").slice(0, 2) || "0");
}

/** Lo que ya está escrito, para seguir tocando desde ahí. */
export function typedFrom(cents: number): string {
  if (cents <= 0) return "";
  const fraction = cents % 100;
  return fraction === 0 ? String(cents / 100) : `${Math.floor(cents / 100)}.${String(fraction).padStart(2, "0")}`;
}

/** Cómo queda lo escrito después de tocar una tecla. Una tecla que daría un monto que no vale no hace nada. */
export function press(typed: string, key: Key, max: number = MAX_CHARGE_CENTS): string {
  if (key === "back") return typed.slice(0, -1);
  if (key === ".") return typed.includes(".") ? typed : `${typed || "0"}.`;
  const [, fraction] = typed.split(".");
  if (fraction !== undefined && fraction.length >= 2) return typed;
  const next = typed === "0" ? key : typed + key;
  return centsOf(next) > max ? typed : next;
}

/** Lo que se va escribiendo, como se ve: "12," mientras falta el resto. */
export const typedText = (lang: Lang, typed: string): string => (typed === "" ? "0" : typed.replace(".", decimalMark(lang)));

/**
 * Un monto que llega de afuera, en centavos. Solo un entero que se puede cobrar: ni "12", ni 12.5, ni un número tan grande
 * que ya perdió los centavos. Null si no.
 */
export const readCents = (value: unknown, max: number = MAX_CHARGE_CENTS): number | null => (typeof value === "number" && Number.isInteger(value) && value > 0 && value <= max ? value : null);
