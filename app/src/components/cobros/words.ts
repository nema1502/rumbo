// Cómo se dicen los montos, las ventas y lo que salió mal. A la vista un monto va como un precio, "$12,50"; lo que lee en voz alta un
// lector de pantalla dice siempre de qué plata es.
import type { Lang, T } from "@/i18n/index.ts";
import { moneyText } from "@/lib/cobros/monto.ts";
import type { ChargeItem } from "@/lib/cobros/reglas.ts";

export const price = (lang: Lang, cents: number): string => `$${moneyText(lang, cents)}`;

/** "12,50 dólares de prueba". */
export const spokenMoney = (t: T, lang: Lang, cents: number): string => (cents === 100 ? t("cobros.monto.uno") : t("cobros.monto", { monto: moneyText(lang, cents) }));

export const salesText = (t: T, n: number): string => (n === 1 ? t("cobros.ventas.uno") : t("cobros.ventas", { n }));

/** "2 Sticker"; un monto escrito a mano no lleva cuántos. */
export const lineText = (t: T, item: Pick<ChargeItem, "name" | "qty">): string => (item.name === null ? t("cobros.suelto") : t("cobros.linea", { n: item.qty, nombre: item.name }));

/** Por qué no se pudo, dicho para quien atiende el stand. Un código sin su texto es "no salió". */
export function tillProblem(t: T, code: string): string {
  const key = `cobros.error.${code}`;
  const text = t(key);
  return text === key ? t("cobros.error.red") : text;
}
