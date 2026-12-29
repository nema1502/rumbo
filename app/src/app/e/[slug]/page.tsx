// La página pública del evento: su isla de borde a borde, con su gente y la luz de la hora, el nombre, cuándo y dónde, y un solo
// botón. Lo que incluye, las otras entradas y quién organiza siguen al deslizar. En el evento de muestra, inscribirse es elegir un
// personaje (SampleScene.tsx). Un evento que entra solo por lista no ofrece ninguna entrada: dice que la inscripción la lleva quien
// organiza.
import { Contar } from "@/components/Contar.tsx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isOver } from "@/components/album/shelf.ts";
import { EventMore, StationCodes, type OfferedTicket } from "@/components/entry/EventMore.tsx";
import { EventScene } from "@/components/entry/EventScene.tsx";
import { drawIncluded, isInItsRow } from "@/components/entry/included.ts";
import { JoinButton } from "@/components/entry/JoinButton.tsx";
import { MainLink } from "@/components/entry/MainLink.tsx";
import { SampleScene } from "@/components/entry/SampleScene.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { isPublicKind } from "@/lib/credential-kinds.ts";
import { CHARACTERS } from "@/lib/nombres-muestra.ts";
import { replayedEvent } from "@/lib/replayed-event.ts";
import { guestSignupEnabled, pollarEnabled } from "@/server/accounts.ts";
import { soldOutTickets } from "@/server/evento/cupo.ts";
import { lookBack } from "@/server/evento/despues.ts";
import { formatEventHeadline, formatEventWhen, joinList } from "@/server/evento/fecha.ts";
import { eventIncludes, prizesToEarn, ticketIncludes, type IncludedDetail } from "@/server/evento/incluye.ts";
import { eventPlace } from "@/server/evento/lugar.tsx";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { panelAccess } from "@/server/panel-sesion.ts";
import { sampleEvent } from "@/server/presencia/muestra.ts";
import { getRepo, type EventRecord, type TicketType, type TicketTypeBenefit } from "@/server/repo.ts";
import { turnstileSiteKey } from "@/server/turnstile.ts";
import { registerAction } from "./inscripcion/actions.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const event = await getRepo().getEventBySlug(slug);
  // Un borrador no tiene página: la vista previa de quien organiza no se indexa ni dice nada afuera.
  if (!event || !event.published) return { robots: { index: false, follow: false } };
  const description = event.description || undefined;
  const metadata: Metadata = { title: event.name, description, openGraph: { title: event.name, description, type: "website" } };
  // Un evento que entra solo por lista se abre con su enlace: no sale en el inicio y tampoco se ofrece a los buscadores.
  return isListOnly(event) ? { ...metadata, robots: { index: false, follow: false } } : metadata;
}

/** Una entrada que se ofrece en la página. */
interface Offer {
  ticket: TicketType;
  isSoldOut: boolean;
}

/** Si se llenó el evento, o el contrato de una entrada ya no emite más, se dice que está agotada. */
async function readOffers(event: EventRecord, tickets: readonly TicketType[]): Promise<Offer[]> {
  const soldOut = await soldOutTickets(getRepo(), event, tickets);
  return tickets.map((ticket) => ({ ticket, isSoldOut: soldOut.has(ticket.id) }));
}

/** La del botón grande: la gratis, si queda lugar; si no, la primera que se pueda sacar. */
const mainOffer = (offers: readonly Offer[]): Offer | undefined =>
  offers.find(({ ticket, isSoldOut }) => !isSoldOut && ticket.priceUsdc === 0) ?? offers.find(({ isSoldOut }) => !isSoldOut) ?? offers[0];

/** En el evento de muestra se entra desde acá, sin formulario. Con las cuentas de Pollar, solo con la entrada que no la pide. */
const needsNoForm = ({ ticket, isSoldOut }: Offer): boolean => !isSoldOut && (!pollarEnabled() || (ticket.priceUsdc === 0 && guestSignupEnabled()));

async function benefitsOf(tickets: readonly TicketType[]): Promise<Map<string, TicketTypeBenefit[]>> {
  const repo = getRepo();
  return new Map(await Promise.all(tickets.map(async ({ id }) => [id, ticketIncludes(await repo.listTicketTypeBenefits(id))] as const)));
}

export default async function EventPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const repo = getRepo();
  const event = await repo.getEventBySlug(slug);
  if (!event) notFound();
  // Un borrador (el evento recién salido de una plantilla) no se ve hasta que se publica. Quien tiene acceso a su
  // panel (la dueña, quien coorganiza, la clave) lo ve con ?vista=1, como va a quedar, con las inscripciones apagadas.
  const preview = !event.published;
  if (preview && (query.vista !== "1" || !(await panelAccess(event)))) notFound();

  const [lang, t] = await Promise.all([getLang(), getT()]);
  // Solo el asistente se inscribe desde la página; oradores, jurado y demás reciben su credencial por invitación.
  const tickets = (await repo.listTicketTypes(event.id)).filter((ticket) => isPublicKind(ticket.credentialKind));
  // La inscripción la lleva quien organiza: la página no ofrece ninguna entrada, ni la inscripción por equipos.
  const listOnly = isListOnly(event);
  // A un evento que ya pasó no se inscribe nadie: el botón muestra lo que quedó de él, si hay algo que se pueda mirar.
  const over = !preview && isOver(event, Date.now());
  const [offers, back, benefits, catalog, { isle, asleep, ...place }, sample] = await Promise.all([
    listOnly || over ? [] : readOffers(event, tickets),
    preview ? null : lookBack(event),
    benefitsOf(tickets),
    repo.listBenefits(event.id),
    eventPlace(event),
    preview ? null : sampleEvent(event),
  ]);

  const path = `/e/${encodeURIComponent(slug)}`;
  const priceOf = ({ priceUsdc }: TicketType) => (priceUsdc === 0 ? t("pago.gratis") : t("pago.precio", { monto: formatAmount(lang, priceUsdc) }));
  /** Lo que se necesita de una entrada para ofrecerla. */
  const shown = ({ ticket, ticket: { id, name, priceUsdc }, isSoldOut }: Offer): OfferedTicket => ({
    id,
    name,
    price: priceOf(ticket),
    isFree: priceUsdc === 0,
    isSoldOut,
    href: preview ? null : `${path}/inscripcion?entrada=${encodeURIComponent(id)}`,
  });
  // De un evento que se repitió con nombres inventados, el nombre va corto, y que es una repetición, escrito abajo.
  const replayed = replayedEvent(event.name);
  const headline = { name: replayed ?? event.name, ...formatEventHeadline(lang, event) };
  const oneTap = sample ? offers.filter(needsNoForm) : [];
  const main = mainOffer(offers);
  const others = offers.filter((offer) => (oneTap.length > 0 ? !oneTap.includes(offer) : offer !== main));

  // Qué incluye el evento (src/server/evento/incluye.ts). Lo que viene solo con una entrada de abajo se dibuja en su renglón; si esa
  // entrada se ofrece arriba, lleva escrito lo que cuesta.
  const sayDetail = (detail: IncludedDetail | null): string | null => {
    if (detail === null) return null;
    if (detail.kind === "sorteo") return t("evento.incluye.sorteo");
    return joinList(lang, detail.tickets.map((ticket) => (ticket.priceUsdc === 0 ? ticket.name : priceOf(ticket))));
  };
  const things = eventIncludes(catalog, tickets, benefits, await prizesToEarn(catalog));
  const rows = new Set(others.map(({ ticket }) => ticket.id));
  const included = drawIncluded(t, things.filter(({ detail }) => !isInItsRow(detail, rows)).map(({ benefit, detail }) => ({ benefit, detail: sayDetail(detail) })));
  const extrasOf = (id: string) =>
    drawIncluded(t, things.filter(({ benefit, detail }) => isInItsRow(detail, rows) && benefits.get(id)?.some((own) => own.id === benefit.id)).map(({ benefit }) => ({ benefit, detail: null })));

  return (
    <>
      {!preview && <Contar page="/e/[slug]" slug={slug} />}
      {preview && (
        <p className="event-preview" role="status">
          <span>{t("kit.vista.aviso")}</span>
          <a className="enlace" href={`/admin/${encodeURIComponent(slug)}/armar`}>
            {t("kit.vista.volver")}
          </a>
        </p>
      )}
      {oneTap.length > 0 ? (
        <SampleScene
          {...place}
          headline={headline}
          isle={isle}
          asleep={asleep}
          eventId={event.id}
          slug={slug}
          start={Math.floor(Math.random() * CHARACTERS.length)}
          tickets={oneTap.map(shown)}
          siteKey={turnstileSiteKey()}
          action={registerAction}
        />
      ) : (
        <EventScene {...place} headline={headline} isle={isle}>
          {back && <MainLink href={back.href}>{t(back.label)}</MainLink>}
          {!back && main && <JoinButton t={t} lang={lang} ticket={main.ticket} isSoldOut={main.isSoldOut} href={shown(main).href} />}
          {!back && !main && <p className="scene-line">{t(over ? "evento.termino" : listOnly ? "evento.porLista" : "evento.sinEntradas")}</p>}
          {main && sample && <p className="scene-note">{t("escena.muestra.inventate")}</p>}
          {replayed !== null && <p className="scene-note">{t("pozo.verdad.replay")}</p>}
        </EventScene>
      )}
      <EventMore
        t={t}
        look={place.look}
        when={formatEventWhen(lang, event)}
        where={headline.where}
        included={included}
        tickets={others.map((offer) => ({ ...shown(offer), extras: extrasOf(offer.ticket.id) }))}
        team={event.teamSignup && offers.length > 0 ? { href: preview ? null : `${path}/equipo` } : null}
        description={event.description}
        organizer={event.organizerName}
      >
        {sample && <StationCodes t={t} stations={sample.stations} />}
      </EventMore>
    </>
  );
}
