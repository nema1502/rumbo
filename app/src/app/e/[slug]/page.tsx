// La página pública del evento: su isla de borde a borde, con su gente y la luz de la hora, el nombre, cuándo y dónde, y un solo
// botón. Lo que incluye, las otras entradas y quién organiza siguen al deslizar. En el evento de muestra, inscribirse es elegir un
// personaje (SampleScene.tsx). Un evento que entra solo por lista no ofrece ninguna entrada: dice que la inscripción la lleva quien
// organiza.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hourIn, toneAt } from "@/components/aura/hour.ts";
import { EventMore, StationCodes, type OtherTicket } from "@/components/entry/EventMore.tsx";
import { EventScene, PriceSticker } from "@/components/entry/EventScene.tsx";
import { drawIncluded } from "@/components/entry/included.ts";
import { MainLink } from "@/components/entry/MainLink.tsx";
import { SampleScene } from "@/components/entry/SampleScene.tsx";
import { Boton } from "@/components/ui.tsx";
import { describeIsland } from "@/components/world/cover/describe.ts";
import { waitingOf } from "@/components/world/cover/event-island.ts";
import { formatAmount } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { isPublicKind } from "@/lib/credential-kinds.ts";
import { SAMPLE_NAMES } from "@/lib/nombres-muestra.ts";
import { getTemplate } from "@/lib/plantillas.ts";
import { guestSignupEnabled, pollarEnabled } from "@/server/accounts.ts";
import { isSoldOut, readContractCapacity } from "@/server/evento/cupo.ts";
import { formatEventHeadline, joinList } from "@/server/evento/fecha.ts";
import { eventIncludes, ticketIncludes } from "@/server/evento/incluye.ts";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { eventCover } from "@/server/evento/tapa.ts";
import { panelAccess } from "@/server/panel-sesion.ts";
import { sampleEvent } from "@/server/presencia/muestra.ts";
import { getRepo, type EventRecord, type TicketType, type TicketTypeBenefit } from "@/server/repo.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { defaultLook } from "@/world/templates.ts";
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

/** Una entrada que se ofrece en la página, con lo que hace falta para su botón. */
interface Offer {
  ticket: TicketType;
  isSoldOut: boolean;
}

/** Si el contrato de una entrada ya no emite más, se dice que está agotada (se lee una vez por minuto, no en cada carga). */
async function readOffers(event: EventRecord, tickets: readonly TicketType[]): Promise<Offer[]> {
  const capacities = await Promise.all(tickets.map((ticket) => readContractCapacity(ticket.contractId ?? event.contractId)));
  return tickets.map((ticket, i) => ({ ticket, isSoldOut: isSoldOut(capacities[i] ?? null) }));
}

/** La del botón grande: la gratis, si queda lugar; si no, la primera que se pueda sacar. */
const mainOffer = (offers: readonly Offer[]): Offer | undefined =>
  offers.find(({ ticket, isSoldOut }) => !isSoldOut && ticket.priceUsdc === 0) ?? offers.find(({ isSoldOut }) => !isSoldOut) ?? offers[0];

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
  const [offers, benefits, catalog, cover, sample] = await Promise.all([
    listOnly ? [] : readOffers(event, tickets),
    benefitsOf(tickets),
    repo.listBenefits(event.id),
    eventCover(event),
    preview ? null : sampleEvent(event),
  ]);

  const path = `/e/${encodeURIComponent(slug)}`;
  const signUpPath = (ticket: TicketType) => (preview ? null : `${path}/inscripcion?entrada=${encodeURIComponent(ticket.id)}`);
  const priceOf = (ticket: TicketType) => (ticket.priceUsdc === 0 ? t("pago.gratis") : t("pago.precio", { monto: formatAmount(lang, ticket.priceUsdc) }));

  // En el evento de muestra se entra desde acá, sin formulario. Con las cuentas de Pollar, solo con la entrada que no la pide.
  const oneTap = sample ? offers.filter(({ ticket, isSoldOut }) => !isSoldOut && (!pollarEnabled() || (ticket.priceUsdc === 0 && guestSignupEnabled()))).map(({ ticket }) => ticket) : [];
  const main = mainOffer(offers);

  // Si la isla no se pudo leer, sale la de su plantilla, con la puerta sola.
  const look = cover?.look ?? defaultLook(getTemplate(event.template)?.id ?? null);
  const places = cover?.places ?? [];
  const scene = { tone: toneAt(hourIn(event.timezone)), look, headline: { name: event.name, ...formatEventHeadline(lang, event) } };
  const isle = <FlatMap look={look} places={places} inside={cover?.entered} waiting={cover && waitingOf(cover)} label={cover && describeIsland(t, lang, cover)} />;

  // Qué incluye el evento y con qué entrada viene cada cosa (src/server/evento/incluye.ts).
  const included = drawIncluded(t, eventIncludes(catalog, tickets, benefits).map(({ benefit, detail }) => ({
    benefit,
    detail: detail === null ? null : detail.kind === "sorteo" ? t("evento.incluye.sorteo") : t("evento.incluye.con", { entrada: joinList(lang, detail.tickets.map((ticket) => ticket.name)) }),
  })));
  const others = offers
    .filter(({ ticket }) => (oneTap.length > 0 ? !oneTap.includes(ticket) : ticket !== main?.ticket))
    .map(({ ticket, isSoldOut }): OtherTicket => ({ id: ticket.id, name: ticket.name, price: priceOf(ticket), isFree: ticket.priceUsdc === 0, isSoldOut, href: signUpPath(ticket) }));

  return (
    <>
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
          {...scene}
          eventId={event.id}
          slug={slug}
          isle={isle}
          asleep={<FlatMap look={look} places={places} waiting={cover?.registered} open={false} />}
          start={Math.floor(Math.random() * SAMPLE_NAMES)}
          tickets={oneTap.map((ticket) => ({ id: ticket.id, name: ticket.name, price: priceOf(ticket), isFree: ticket.priceUsdc === 0 }))}
          action={registerAction}
        />
      ) : (
        <EventScene
          {...scene}
          isle={isle}
          action={
            main ? (
              <>
                {!main.isSoldOut && <PriceSticker t={t} amount={main.ticket.priceUsdc === 0 ? null : formatAmount(lang, main.ticket.priceUsdc)} />}
                <MainButton label={t(main.isSoldOut ? "evento.entrada.agotada" : main.ticket.priceUsdc === 0 ? "aura.evento.sumarme" : "evento.entrada.comprar")} href={main.isSoldOut ? null : signUpPath(main.ticket)} />
                {sample && <p className="scene-note">{t("aura.muestra.inventate")}</p>}
              </>
            ) : (
              <p className="scene-line">{t(listOnly ? "evento.porLista" : "evento.sinEntradas")}</p>
            )
          }
        />
      )}
      <EventMore
        t={t}
        look={look}
        included={included}
        tickets={others}
        team={event.teamSignup && offers.length > 0 ? { href: preview ? null : `${path}/equipo` } : null}
        description={event.description}
        organizer={event.organizerName}
      >
        {sample && <StationCodes t={t} stations={sample.stations} />}
      </EventMore>
    </>
  );
}

/** El botón grande. Sin enlace (agotada, o la vista previa de un borrador) se ve apagado. */
function MainButton({ label, href }: { label: string; href: string | null }) {
  if (!href) return <Boton disabled>{label}</Boton>;
  return <MainLink href={href}>{label}</MainLink>;
}
