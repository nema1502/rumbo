// Lo que sigue al deslizar en la página de un evento: lo que incluye, en dibujos, las otras entradas, inscribir un equipo y quién lo
// organiza. Los códigos de los puestos, al fondo, y solo en el evento de muestra.
import type { ReactNode } from "react";
import { SceneMore } from "@/components/aura/Scene.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";
import { formatStationCode } from "@/lib/station-code.ts";
import type { SampleStation } from "@/lib/guia-muestra.ts";
import type { WorldLook } from "@/world/types.ts";
import { Included } from "./Included.tsx";
import type { IncludedThing } from "./included.ts";

/** Una entrada que no es la del botón grande: su nombre, su precio y a dónde lleva. */
export interface OtherTicket {
  id: string;
  name: string;
  price: string;
  isFree: boolean;
  isSoldOut: boolean;
  /** Null en la vista previa de un borrador: se ve como va a quedar, pero no lleva a ningún lado. */
  href: string | null;
}

interface EventMoreProps {
  t: T;
  look: WorldLook;
  included: readonly IncludedThing[];
  tickets: readonly OtherTicket[];
  /** Donde se inscribe un equipo entero, si el evento es por equipos. Null: se ve apagado. */
  team: { href: string | null } | null;
  description: string;
  organizer: string;
  children?: ReactNode;
}

function Ticket({ t, ticket }: { t: T; ticket: OtherTicket }) {
  const action = t(ticket.isSoldOut ? "evento.entrada.agotada" : ticket.isFree ? "aura.evento.sumarme" : "evento.entrada.comprar");
  return (
    <li className="ticket">
      <strong data-dato>{ticket.name}</strong>
      <span>
        {ticket.price}
        {/* Pagar en bolivianos, con el QR de cualquier banco, todavía no está: se dice, y no se ofrece. */}
        {!ticket.isFree && !ticket.isSoldOut && (
          <small>
            {t("evento.entrada.banco")}, {t("evento.entrada.pronto")}
          </small>
        )}
      </span>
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

export function EventMore({ t, look, included, tickets, team, description, organizer, children }: EventMoreProps) {
  return (
    <SceneMore>
      {included.length > 0 && (
        <section aria-label={t("evento.incluye")}>
          <Included things={included} look={look} />
        </section>
      )}
      {(tickets.length > 0 || team) && (
        <ul className="tickets" aria-label={t("evento.entradas")}>
          {tickets.map((ticket) => (
            <Ticket key={ticket.id} t={t} ticket={ticket} />
          ))}
          {team && (
            <li className="ticket">
              <strong>{t("aura.evento.enEquipo")}</strong>
              {team.href ? (
                <BotonEnlace href={team.href} variante="secundario">
                  {t("aura.evento.sumarnos")}
                </BotonEnlace>
              ) : (
                <button type="button" className="boton boton-secundario" disabled>
                  {t("aura.evento.sumarnos")}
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
