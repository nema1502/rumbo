// La plata, como se la escribe en un precio: "$80" o "$0,50". Un monto con centavos los muestra enteros.
import type { Lang } from "../i18n/index.ts";

const LOCALES: Record<Lang, string> = { es: "es-BO", en: "en-US" };

export function formatDollars(lang: Lang, amount: number): string {
  const cents = Math.round(amount * 100);
  const decimals = cents % 100 === 0 ? 0 : 2;
  const text = (cents / 100).toLocaleString(LOCALES[lang], { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `$${text}`;
}
