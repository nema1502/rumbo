// Los montos de la pantalla en vivo, como se leen en cada idioma.
import { formatAmount, type Lang } from "../../../i18n/index.ts";

/** "0,50" y "12", no "0,5" ni "12,00": un monto con centavos los muestra enteros. */
export function formatDollars(lang: Lang, amount: number): string {
  const text = formatAmount(lang, amount);
  return /[.,]\d$/.test(text) ? `${text}0` : text;
}
