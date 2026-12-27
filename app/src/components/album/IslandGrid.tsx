// La grilla del álbum: una figurita por evento, con su nombre y una línea. La figurita entera se toca.
import Link from "next/link";
import type { ReactNode } from "react";
import type { EventIsland } from "@/components/world/cover/event-island.ts";
import type { T } from "@/i18n/index.ts";
import { EmptySea } from "./EmptySea.tsx";
import { IslandLink } from "./IslandLink.tsx";
import { IslandView } from "./IslandView.tsx";

interface IslandTileProps {
  href: string;
  island: EventIsland | undefined;
  hour: number | null;
  name: string;
  /** Una línea abajo del nombre: cuándo es, a qué hora llegaste, si es un borrador. */
  line: ReactNode;
  /** Va a la página del evento y se lleva la isla consigo. Con `eager` la página se trae de antes: hace falta para viajar. */
  travels?: boolean;
  eager?: boolean;
  /** Lo que va pegado en la figurita: que es gratis. */
  tag?: ReactNode;
  /** Lo que va en su esquina y se toca aparte. */
  corner?: ReactNode;
}

export function IslandTile({ href, island, hour, name, line, travels = false, eager = false, tag, corner }: IslandTileProps) {
  const words = (
    <>
      <span className="island-tile-picture">
        <IslandView mini island={island} hour={hour} />
        {tag}
      </span>
      <strong data-dato>{name}</strong>
      <small>{line}</small>
    </>
  );
  return (
    <li className="island-tile" data-island-card>
      {travels ? (
        <IslandLink className="tarjeta-toca" href={href} prefetch={eager}>
          {words}
        </IslandLink>
      ) : (
        // Las credenciales llevan su clave en la dirección, y los paneles leen la red: ninguna se trae de antes.
        <Link className="tarjeta-toca" href={href} prefetch={false}>
          {words}
        </Link>
      )}
      {corner && <span className="island-corner">{corner}</span>}
    </li>
  );
}

/** El lugar vacío del álbum: la isla que falta es la tuya. */
export function BuildTile({ t }: { t: T }) {
  return (
    <li className="island-tile">
      <Link className="tarjeta-toca" href="/admin/nuevo" prefetch={false}>
        <span className="island-view island-small island-missing">
          <EmptySea mini outline>
            <path d="M-26 0H26M0-26V26" stroke="#fbf6ec" strokeWidth="13" strokeLinecap="round" />
          </EmptySea>
        </span>
        <strong>{t("album.armar")}</strong>
      </Link>
    </li>
  );
}

export function IslandGrid({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="island-shelf">
      <h2>{title}</h2>
      <ul className="island-grid">{children}</ul>
    </section>
  );
}
