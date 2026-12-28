// Lo que sigue al deslizar en la página de un evento: hasta cuándo es, lo que incluye, en dibujos, las otras entradas, inscribir un equipo
// y quién lo organiza. Los códigos de los puestos, al fondo, y solo en el evento de muestra.
import type { ReactNode } from "react";
import { SceneMore } from "@/components/scene/Scene.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";
import { formatStationCode } from "@/lib/station-code.ts";
import type { SampleStation } from "@/lib/guia-muestra.ts";
import type { WorldLook } from "@/world/types.ts";
import type { EventWhen } from "@/server/evento/fecha.ts";
import { Included, PlaceDrawing } from "./Included.tsx";
import type { IncludedThing } from "./included.ts";

export interface OfferedTicket {
  id: string;
  name: string;
  price: string;
  isFree: boolean;
  isSoldOut: boolean;
  /** Null en la vista previa de un borrador: se ve como va a quedar, pero no lleva a ningún lado. */
  href: string | null;
}

/** Una entrada que no es la del botón grande, con lo que trae solo ella: va dibujado en su renglón, y no hace falta escribir de cuál es. */
export interface OtherTicket extends OfferedTicket {
  extras: readonly IncludedThing[];
}

interface EventMoreProps {
  t: T;
  look: WorldLook;
  /** Desde cuándo y hasta cuándo, entero: arriba, en la escena, va lo más corto que se entiende. */
  when: EventWhen;
  where: string;
  included: readonly IncludedThing[];
  tickets: readonly OtherTicket[];
  /** Donde se inscribe un equipo entero, si el evento es por equipos. Null: se ve apagado. */
  team: { href: string | null } | null;
  description: string;
  organizer: string;
  children?: ReactNode;
}

function Ticket({ t, look, ticket }: { t: T; look: WorldLook; ticket: OtherTicket }) {
  const action = t(ticket.isSoldOut ? "evento.entrada.agotada" : ticket.isFree ? "escena.evento.sumarme" : "evento.entrada.comprar");
  return (
    <li className="ticket">
      {ticket.extras.length > 0 && (
        <i className="ticket-extras">
          {ticket.extras.map(({ id, name, place }) => (
            <PlaceDrawing key={id} id={place} look={look} label={name} />
          ))}
        </i>
      )}
      <strong data-dato>{ticket.name}</strong>
      <span data-dato>{ticket.price}</span>
      {ticket.isSoldOut || !ticket.href ? (
        <button type="button" className="boton boton-secundario" disabled>
          {action}
        </button>
      ) : (
        <BotonEnlace href={ticket.href} variante="secundario">
          {action}
        </BotonEnlace>
      )}
    </li>
  );
}

export function EventMore({ t, look, when, where, included, tickets, team, description, organizer, children }: EventMoreProps) {
  return (
    <SceneMore>
      <p className="event-dates" data-dato>
        <strong>{when.date}</strong> <span>{when.time}</span> <span>{where}</span>
      </p>
      {included.length > 0 && (
        <section aria-label={t("evento.incluye")}>
          <Included things={included} look={look} />
        </section>
      )}
      {(tickets.length > 0 || team) && (
        <ul className="tickets" aria-label={t("evento.entradas")}>
          {tickets.map((ticket) => (
            <Ticket key={ticket.id} t={t} look={look} ticket={ticket} />
          ))}
          {team && (
            <li className="ticket">
              <strong>{t("escena.evento.enEquipo")}</strong>
              {team.href ? (
                <BotonEnlace href={team.href} variante="secundario">
                  {t("escena.evento.sumarnos")}
                </BotonEnlace>
              ) : (
                <button type="button" className="boton boton-secundario" disabled>
                  {t("escena.evento.sumarnos")}
                </button>
              )}
            </li>
          )}
        </ul>
      )}
      <div className="event-about">
        {description && <p data-dato>{description}</p>}
        <p>{t("evento.organiza", { nombre: organizer })}</p>
      </div>
      {children}
    </SceneMore>
  );
}

/** Los códigos con que se abre cada puesto en el escáner: en el evento de muestra son públicos, para atenderlo uno mismo. */
export function StationCodes({ t, stations }: { t: T; stations: readonly SampleStation[] }) {
  return (
    <details className="comprobar station-codes">
      <summary>{t("muestra.evento.codigos")}</summary>
      <p>{t("muestra.evento.codigosTexto")}</p>
      <ul>
        {stations.map((station) => (
          <li key={station.code}>
            <span>{station.name || t("escaner.puerta")}</span> <code>{formatStationCode(station.code)}</code>
          </li>
        ))}
      </ul>
      <a className="enlace" href="/scan" target="_blank" rel="noopener">
        {t("muestra.evento.escaner")}
      </a>
    </details>
  );
}
