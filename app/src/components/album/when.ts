// Cuándo es un evento, dicho como se dice: "Ahora", "Hoy, 19:00", "Este sábado, 9:00". Va arriba de su nombre, en letra chica.
// La fecha completa, con su final, sigue en la página del evento (formatEventWhen).
import { formatDate, sameDay, type Lang, type T } from "../../i18n/index.ts";
import { isOn, isOver, type EventClock } from "./shelf.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "9:00", y en inglés "9:00 AM": en grande, un cero adelante solo estorba. */
export const clockAt = (lang: Lang, iso: string, timezone: string): string => formatDate(lang, iso, timezone, { hour: "numeric", minute: "2-digit" }).replace(/^0(?=\d)/, "");

export function shortWhen(t: T, lang: Lang, event: EventClock, now: number): string {
  const { startsAt, timezone } = event;
  if (isOn(event, now)) return t("album.ahora");
  const hora = clockAt(lang, startsAt, timezone);
  const inDays = (days: number) => sameDay(startsAt, now + days * DAY_MS, timezone);
  if (!isOver(event, now)) {
    if (inDays(0)) return t("album.hoy", { hora });
    if (inDays(1)) return t("album.manana", { hora });
    // De acá a seis días, el nombre del día alcanza para saber cuál es.
    if ([2, 3, 4, 5, 6].some(inDays)) return t("album.este", { dia: formatDate(lang, startsAt, timezone, { weekday: "long" }), hora });
  }
  const isThisYear = formatDate(lang, startsAt, timezone, { year: "numeric" }) === formatDate(lang, new Date(now).toISOString(), timezone, { year: "numeric" });
  return capitalize(formatDate(lang, startsAt, timezone, { weekday: "short", day: "numeric", month: "short", ...(isThisYear ? {} : { year: "numeric" }) }));
}
