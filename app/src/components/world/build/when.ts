// El día y la hora del evento, como se eligen y como se leen. Se guardan como "AAAA-MM-DDTHH:mm" en la hora del lugar: acá
// se los lee como si fueran UTC, para que ningún navegador los vuelva a correr.
import { formatDate, type T } from "../../../i18n/format.ts";
import type { Lang } from "../../../i18n/types.ts";

/** Las horas que se ofrecen con un toque, cada una con la luz que va a tener la isla. */
export const HOURS = [
  { id: "morning", time: "09:00", icon: "sun" },
  { id: "afternoon", time: "15:00", icon: "dusk" },
  { id: "evening", time: "19:00", icon: "moon" },
] as const;

export const dayOf = (local: string): string => local.slice(0, 10);
export const timeOf = (local: string): string => local.slice(11, 16);

const formatDay = (lang: Lang, day: string, length: "short" | "long"): string =>
  formatDate(lang, `${day}T00:00Z`, "UTC", { weekday: length, day: "numeric", month: length });

/** "Sáb, 16 ene". */
export function shortDay(lang: Lang, day: string): string {
  const text = formatDay(lang, day, "short");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "09:00", y en inglés "9:00 AM". */
export function clock(lang: Lang, time: string): string {
  return formatDate(lang, `2000-01-01T${time}Z`, "UTC", { hour: "2-digit", minute: "2-digit" });
}

/** Cuándo termina, en palabras: la hora sola si es el mismo día, y con el día si no. */
export function endSentence(t: T, lang: Lang, startsAtLocal: string, lastsMs: number): string {
  const end = new Date(Date.parse(`${startsAtLocal}Z`) + lastsMs).toISOString();
  const hora = clock(lang, timeOf(end));
  if (dayOf(end) === dayOf(startsAtLocal)) return t("mundo.armar.cuando.termina", { hora });
  return t("mundo.armar.cuando.terminaOtroDia", { dia: formatDay(lang, dayOf(end), "long"), hora });
}
