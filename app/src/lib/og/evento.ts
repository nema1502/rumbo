// Lo que dice la imagen que sale cuando se comparte el enlace de un evento (WhatsApp, un grupo): el nombre, qué día y a qué hora
// en la zona del evento, la ciudad y quién organiza. Va siempre en castellano: WhatsApp pide la imagen sin la cookie del idioma y
// sin el ?lang=en del enlace, así que no hay cómo saber en qué idioma se lee.
import { formatDate } from "../../i18n/index.ts";

const LANG = "es";

/** El bloque oscuro de la marca (docs/marca.md): fondo tinta, texto papel y el naranja para lo fuerte. */
export const OG_COLORS = { fondo: "#0F1C2E", texto: "#F7F2E8", acento: "#E8541E" } as const;

export interface OgEvent {
  name: string;
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  place: string;
  venue: string | null;
  organizerName: string;
  published: boolean;
}

export interface OgEventCard {
  name: string;
  /** Lo que cabe leer en la miniatura de un chat: "Dom 22 nov", "09:00" y "La Paz". */
  facts: string[];
  organizer: string;
}

/** "Dom 22 nov": sin las comas ni los puntos con que cada idioma separa. */
function shortDate({ startsAt, timezone }: OgEvent): string {
  const text = formatDate(LANG, startsAt, timezone, { weekday: "short", day: "numeric", month: "short" }).replace(/[.,]/g, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Los textos de la imagen, o null si el evento no existe o es un borrador: sin página, tampoco hay imagen. */
export function ogEventCard(event: OgEvent | null): OgEventCard | null {
  if (!event || !event.published) return null;
  const { name, startsAt, timezone, place, organizerName } = event;
  const time = formatDate(LANG, startsAt, timezone, { hour: "2-digit", minute: "2-digit" });
  return { name, facts: [shortDate(event), time, place], organizer: organizerName };
}
