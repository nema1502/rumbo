// /auspiciar/<enlace>: quien auspicia un evento de verdad pone la plata desde su celular y, desde ahí, decide qué celulares de la puerta
// cuentan. El enlace se lo manda quien organiza (server/presencia/celular/invitacion.ts), y es del primer celular que lo toma. No se
// indexa ni manda referente (next.config.ts).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { partOf } from "@/components/scene/hour.ts";
import { closingTime } from "@/components/sponsor/PoolCheck.tsx";
import { SponsorSeat } from "@/components/sponsor/seat/SponsorSeat.tsx";
import { waitingOf } from "@/components/world/cover/event-island.ts";
import { formatAmount } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { formatEventHeadline } from "@/server/evento/fecha.ts";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { eventCover } from "@/server/evento/tapa.ts";
import { invitation, invitationState } from "@/server/presencia/celular/invitacion.ts";
import { invitePath } from "@/server/presencia/celular/tablas.ts";
import { hourIn } from "@/world/clock.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { defaultLook } from "@/world/templates.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ token: string }>;

/** Lo que se ve del enlace en el chat donde lo mandaron: de qué evento es y cuánto se paga. */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const [t, lang, invited] = await Promise.all([getT(), getLang(), invitation((await params).token)]);
  if (!invited) return { title: t("auspicia.titulo") };
  const { event, deal } = invited;
  const title = `${t("auspicia.titulo")}, ${event.name}`;
  const description = t("auspicia.vista", { monto: formatAmount(lang, Number(deal.perPerson)), maximo: formatAmount(lang, deal.maxPeople) });
  return { title, description, openGraph: { title, description, type: "website" }, robots: { index: false, follow: false } };
}

export default async function SponsorPage({ params }: { params: Params }) {
  const { token } = await params;
  const invited = await invitation(token);
  if (!invited) notFound();
  const { event, deal } = invited;
  const [lang, first, cover] = await Promise.all([getLang(), invitationState(invited), eventCover(event)]);
  // Si la isla no se pudo leer, sale una con la fuente sola.
  const look = cover?.look ?? defaultLook(null);
  const isle = <FlatMap look={look} places={cover?.places ?? ["fountain"]} inside={cover?.entered} waiting={cover && waitingOf(cover)} next="fountain" />;
  const about = {
    name: event.name,
    path: event.published && !isListOnly(event) ? `/e/${encodeURIComponent(event.slug)}` : null,
    ...formatEventHeadline(lang, event),
    organizer: event.organizerName,
    closes: closingTime(lang, { closesAt: new Date(deal.closesAt * 1000).toISOString() }),
  };
  return <SponsorSeat token={token} path={invitePath(token)} eventId={event.id} deal={deal} first={first} event={about} look={look} tone={partOf(hourIn(Date.now(), event.timezone))} isle={isle} />;
}
