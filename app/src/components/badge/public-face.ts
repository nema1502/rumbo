// De lo que cuenta la red (publicBadge) a lo que se dibuja: lo comparten la página de una insignia, su imagen y la que sale en un chat.
import { formatDate } from "@/i18n/index.ts";
import type { Lang } from "@/i18n/types.ts";
import { eventCover, withEmbeddedLogo } from "@/server/evento/tapa.ts";
import type { PublicBadge } from "@/server/insignia/insignia.ts";
import { defaultLook } from "@/world/templates.ts";
import { medalFace, type BadgeFace } from "./face.ts";

const SHORT: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** Sin evento que nombrar, o si no se pudo leer su isla, va una isla cualquiera con su puerta. */
export async function publicFace(badge: PublicBadge, { forImage = false, lang = "es" as Lang } = {}): Promise<BadgeFace> {
  const { event, arrival } = badge;
  const cover = event && (await eventCover(event));
  const look = cover ? (forImage ? await withEmbeddedLogo(cover) : cover).look : defaultLook(null);
  return medalFace({ look, places: cover?.places ?? [], at: arrival?.at, timezone: event?.timezone, number: arrival?.place ?? null, engraved: [event?.name, badgeDay(lang, badge, SHORT)] });
}

/** El día en que entró. Null si es de un evento del que no se dice nada: tampoco cuándo. */
export const badgeDay = (lang: Lang, { event, arrival, givenAt }: PublicBadge, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }): string | null =>
  event && formatDate(lang, arrival?.at ?? givenAt, event.timezone, options);

/** A qué hora la leyó la puerta, para el revés de la medalla. */
export const badgeTime = (lang: Lang, { event, arrival }: PublicBadge): string | null => (event && arrival?.at ? formatDate(lang, arrival.at, event.timezone, { hour: "2-digit", minute: "2-digit" }) : null);
