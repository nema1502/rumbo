// Lo que dice la imagen que sale cuando se comparte el enlace de un evento (WhatsApp, un grupo): el nombre, la
// fecha y la hora en la zona del evento, el lugar y quién organiza. Va siempre en castellano: WhatsApp pide la
// imagen sin la cookie del idioma y sin el ?lang=en del enlace, así que no hay cómo saber en qué idioma se lee.
import { makeT } from "../../i18n/index.ts";
import { formatEventWhen, formatEventWhere } from "../../server/evento/fecha.ts";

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
  date: string;
  time: string;
  where: string;
  organizer: string;
}

/** Los textos de la imagen, o null si el evento no existe o es un borrador: sin página, tampoco hay imagen. */
export function ogEventCard(event: OgEvent | null): OgEventCard | null {
  if (!event || !event.published) return null;
  const when = formatEventWhen(LANG, event);
  return {
    name: event.name,
    date: when.date,
    time: when.time,
    where: formatEventWhere(event),
    organizer: makeT(LANG)("evento.organiza", { nombre: event.organizerName }),
  };
}
