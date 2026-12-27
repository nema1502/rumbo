// La página pública del evento: el afiche (nombre, fecha, lugar, qué incluye) y las entradas, cada una
// con su único botón. Primero se elige la entrada; el formulario viene después, en /e/[slug]/inscripcion.
// Un evento que entra solo por lista muestra el afiche y, en lugar de las entradas, una línea: la inscripción la
// lleva quien organiza.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "@/components/evento/evento.css";
import { EntrarDeMuestra } from "@/components/evento/EntrarDeMuestra.tsx";
import { FilaEntrada } from "@/components/evento/FilaEntrada.tsx";
import { Aviso, Boton, BotonEnlace, Chip } from "@/components/ui.tsx";
import { EventCover } from "@/components/world/cover/EventCover.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { isPublicKind } from "@/lib/credential-kinds.ts";
import { SAMPLE_NAMES } from "@/lib/nombres-muestra.ts";
import { formatStationCode } from "@/lib/station-code.ts";
import { guestSignupEnabled, pollarEnabled } from "@/server/accounts.ts";
import { isSoldOut, readContractCapacity } from "@/server/evento/cupo.ts";
import { formatEventWhen, formatEventWhere, joinList } from "@/server/evento/fecha.ts";
import { eventIncludes, ticketIncludes } from "@/server/evento/incluye.ts";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { eventCover } from "@/server/evento/tapa.ts";
import { panelAccess } from "@/server/panel-sesion.ts";
import { sampleEvent } from "@/server/presencia/muestra.ts";
import { getRepo, type TicketTypeBenefit } from "@/server/repo.ts";
import { sampleRegisterAction } from "./inscripcion/actions.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

/** Hasta cuántas cosas de "Qué incluye" se muestran enteras; con más, se ven dos y el resto se despliega. */
const INCLUIDOS_ENTEROS = 4;
const INCLUIDOS_A_LA_VISTA = 2;

function Incluido({ name, detail }: { name: string; detail: string | null }) {
  return (
    <li>
      <span>{name}</span>
      {detail && <span className="detalle">{detail}</span>}
    </li>
  );
}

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

export default async function EventPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const repo = getRepo();
  const event = await repo.getEventBySlug(slug);
  if (!event) notFound();
  // Un borrador (el evento recién salido de una plantilla) no se ve hasta que se publica. Quien tiene acceso a su
  // panel (la dueña, quien coorganiza, la clave) lo ve con ?vista=1, como va a quedar, con las inscripciones apagadas.
  const preview = !event.published;
  if (preview && (query.vista !== "1" || !(await panelAccess(event)))) notFound();

  const lang = await getLang();
  const t = await getT();
  const [allTickets, catalog, cover] = await Promise.all([repo.listTicketTypes(event.id), repo.listBenefits(event.id), eventCover(event)]);
  // Solo el asistente se inscribe desde la página; oradores, jurado y demás reciben su credencial por invitación.
  const tickets = allTickets.filter((ticket) => isPublicKind(ticket.credentialKind));
  const benefitsByTicket = new Map<string, TicketTypeBenefit[]>();
  for (const ticket of tickets) benefitsByTicket.set(ticket.id, ticketIncludes(await repo.listTicketTypeBenefits(ticket.id)));

  const when = formatEventWhen(lang, event);
  const sample = preview ? null : await sampleEvent(event);
  const hasFree = tickets.some((ticket) => ticket.priceUsdc === 0);
  // La inscripción la lleva quien organiza: la página no ofrece ninguna entrada, ni la inscripción por equipos.
  const listOnly = isListOnly(event);
  // Si el contrato de una entrada ya no emite más, la tarjeta dice "Agotada" (se lee una vez por minuto, no en cada carga).
  const cupos = listOnly ? [] : await Promise.all(tickets.map((ticket) => readContractCapacity(ticket.contractId ?? event.contractId)));

  // En el evento de muestra se entra desde acá, sin formulario. Con las cuentas de Pollar, solo con la entrada que no la pide.
  const oneTap = sample ? tickets.filter((ticket, i) => !isSoldOut(cupos[i] ?? null) && (!pollarEnabled() || (ticket.priceUsdc === 0 && guestSignupEnabled()))) : [];

  // Qué incluye el evento y con qué entrada viene cada cosa (src/server/evento/incluye.ts).
  const included = eventIncludes(catalog, tickets, benefitsByTicket).map(({ benefit, detail }) => ({
    benefit,
    detail: detail === null ? null : detail.kind === "sorteo" ? t("evento.incluye.sorteo") : t("evento.incluye.con", { entrada: joinList(lang, detail.tickets.map((ticket) => ticket.name)) }),
  }));

  const visibles = included.length > INCLUIDOS_ENTEROS ? INCLUIDOS_A_LA_VISTA : included.length;

  return (
    <section className="evento">
      {preview && (
        <p className="vista-previa" role="status">
          <span>{t("kit.vista.aviso")}</span>
          <a className="enlace" href={`/admin/${encodeURIComponent(slug)}/armar`}>
            {t("kit.vista.volver")}
          </a>
        </p>
      )}
      <header className="evento-afiche">
        <EventCover t={t} lang={lang} cover={cover}>
          {hasFree && <Chip estado="listo">{t("inicio.gratis")}</Chip>}
        </EventCover>
        <h1>{event.name}</h1>
        <p className="evento-cuando">
          <strong>{when.date}</strong>
          <span>{when.time}</span>
          <span>{formatEventWhere(event)}</span>
        </p>
        {event.description && <p className="evento-descripcion">{event.description}</p>}
        <p className="evento-organiza">{t("evento.organiza", { nombre: event.organizerName })}</p>
        {included.length > 0 && (
          <div className="evento-incluye-bloque">
            <h2 className="evento-subtitulo">{t("evento.incluye")}</h2>
            <ul className="evento-incluye">{included.slice(0, visibles).map(({ benefit, detail }) => <Incluido key={benefit.id} name={benefit.name} detail={detail} />)}</ul>
            {included.length > visibles && (
              // Un evento de varios días lista una comida por franja: el resto se despliega, para que la entrada quede a la vista.
              <details className="evento-incluye-mas">
                <summary>{t("kit.evento.verMas", { n: included.length - visibles })}</summary>
                <ul className="evento-incluye">{included.slice(visibles).map(({ benefit, detail }) => <Incluido key={benefit.id} name={benefit.name} detail={detail} />)}</ul>
              </details>
            )}
          </div>
        )}
      </header>
      <div className="evento-entradas">
        {sample && oneTap.length === 0 && (
          <Aviso>
            {t("muestra.evento.texto")} {t("muestra.evento.inventado")}
          </Aviso>
        )}
        {oneTap.length > 0 && (
          <EntrarDeMuestra
            eventId={event.id}
            slug={slug}
            action={sampleRegisterAction}
            start={Math.floor(Math.random() * SAMPLE_NAMES)}
            tickets={oneTap.map((ticket) => {
              const monto = formatAmount(lang, ticket.priceUsdc);
              const names = (benefitsByTicket.get(ticket.id) ?? []).map((b) => b.name);
              const free = ticket.priceUsdc === 0;
              return {
                id: ticket.id,
                name: ticket.name,
                free,
                price: free ? t("pago.gratis") : t("pago.precio", { monto }),
                includes: names.length > 0 ? t("evento.entrada.incluye", { lista: joinList(lang, names) }) : null,
                action: free ? t("evento.entrada.inscribirme") : t("evento.form.confirmarPago", { monto }),
              };
            })}
          />
        )}
        {(oneTap.length === 0 || oneTap.length < tickets.length) && <h2 className="evento-subtitulo">{t("evento.entradas")}</h2>}
        {listOnly ? (
          <Aviso>{t("evento.porLista")}</Aviso>
        ) : tickets.length === 0 ? (
          <Aviso>{t("evento.sinEntradas")}</Aviso>
        ) : (
          tickets.map((ticket, i) => oneTap.includes(ticket) ? null : (
            <FilaEntrada
              key={ticket.id}
              ticket={ticket}
              benefits={benefitsByTicket.get(ticket.id) ?? []}
              href={`/e/${encodeURIComponent(slug)}/inscripcion?entrada=${encodeURIComponent(ticket.id)}`}
              lang={lang}
              t={t}
              soldOut={isSoldOut(cupos[i] ?? null)}
              secondary={ticket.priceUsdc > 0 && hasFree}
              preview={preview}
            />
          ))
        )}
        {!listOnly && event.teamSignup && tickets.length > 0 && preview && (
          <Boton variante="secundario" disabled>
            {t("kit.equipo.boton")}
          </Boton>
        )}
        {!listOnly && event.teamSignup && tickets.length > 0 && !preview && (
          <BotonEnlace variante="secundario" href={`/e/${encodeURIComponent(slug)}/equipo`}>
            {t("kit.equipo.boton")}
          </BotonEnlace>
        )}
        {sample && (
          <details className="comprobar muestra-codigos">
            <summary>{t("muestra.evento.codigos")}</summary>
            <p>{t("muestra.evento.codigosTexto")}</p>
            <ul>
              {sample.stations.map((station) => (
                <li key={station.code}>
                  <span>{station.name || t("escaner.puerta")}</span> <code>{formatStationCode(station.code)}</code>
                </li>
              ))}
            </ul>
            <a className="enlace" href="/scan" target="_blank" rel="noopener">
              {t("muestra.evento.escaner")}
            </a>
          </details>
        )}
      </div>
    </section>
  );
}
