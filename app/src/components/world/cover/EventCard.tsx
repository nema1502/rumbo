// Un evento en la lista: su isla de tapa y, abajo, qué es, cuándo y dónde. Toda la tarjeta lleva a su página; para el teclado
// y el lector de pantalla es un solo enlace, con el nombre del evento.
import Link from "next/link";
import { Chip } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";
import { Icon } from "@/world/icons.tsx";
import { FlatMap } from "@/world/FlatMap.tsx";
import "./cover.css";
import type { EventIsland } from "./event-island.ts";

interface EventCardProps {
  t: T;
  href: string;
  name: string;
  when: string;
  where: string;
  isFree: boolean;
  /** Sin isla (no se pudo leer), la tarjeta sale igual, con sus datos. */
  island: EventIsland | undefined;
}

export function EventCard({ t, href, name, when, where, isFree, island }: EventCardProps) {
  return (
    <article className="tarjeta tarjeta-enlace event-card">
      {island && (
        <div className="event-card-cover">
          <FlatMap mini cover look={island.look} places={island.places} />
        </div>
      )}
      <div className="event-card-text">
        <h2>
          <Link href={href}>{name}</Link>
        </h2>
        <p>
          <Icon name="calendar" />
          {when}
        </p>
        <p>
          <Icon name="pin" />
          {where}
        </p>
        {isFree && <Chip estado="listo">{t("inicio.gratis")}</Chip>}
        <span className="event-card-open" aria-hidden="true">
          {t("inicio.abrir")}
          <Icon name="next" />
        </span>
      </div>
    </article>
  );
}
