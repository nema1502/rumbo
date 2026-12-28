// La pantalla de /eventos: el que sigue de tapa, y al deslizar los demás, el lugar para el tuyo y las puertas de quien trabaja.
import Link from "next/link";
import { SceneMore } from "@/components/scene/Scene.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import { waitingOf, type EventCoverData, type EventIsland } from "@/components/world/cover/event-island.ts";
import type { Lang, T } from "@/i18n/index.ts";
import type { EventRecord } from "@/server/repo.ts";
import { Icon } from "@/world/icons.tsx";
import { EmptyCover } from "./EmptyCover.tsx";
import { eventHour } from "./hour.ts";
import { IslandCover } from "./IslandCover.tsx";
import { InstallRumbo } from "./InstallRumbo.tsx";
import { BuildTile, IslandGrid, IslandTile } from "./IslandGrid.tsx";
import { IslandLink } from "./IslandLink.tsx";
import type { Shelf } from "./shelf.ts";
import { shortWhen } from "./when.ts";

/** Cuántas figuritas viajan: esas traen su página de antes, y traerlas todas sería mucho. Las otras abren como cualquier enlace. */
const TRAVELLING = 6;

export interface EventsAlbumProps {
  t: T;
  lang: Lang;
  now: number;
  shelf: Shelf<EventRecord>;
  islands: ReadonlyMap<string, EventIsland>;
  /** Los que tienen una entrada gratis. */
  free: ReadonlySet<string>;
  /** Cuánta gente hay en el de la tapa. */
  crowd: EventCoverData | undefined;
  /** Si en este servidor cualquiera puede armar un evento. */
  canBuild: boolean;
}

export function EventsAlbum({ t, lang, now, shelf: { next, also, later, past }, islands, free, crowd, canBuild }: EventsAlbumProps) {
  const tile = (event: EventRecord, i: number) => (
    <IslandTile
      key={event.id}
      travels={i < TRAVELLING}
      href={`/e/${event.slug}`}
      name={event.name}
      line={<span data-dato>{shortWhen(t, lang, event, now)}</span>}
      island={islands.get(event.id)}
      hour={eventHour(event, now)}
      tag={free.has(event.id) && <span className="free-tag">{t("album.gratis")}</span>}
    />
  );
  const rows = [
    { title: t("album.tambien"), events: also },
    { title: t("album.despues"), events: later },
    { title: t(also.length + later.length > 0 ? "album.antes" : "album.mas"), events: past },
  ].filter(({ events }) => events.length > 0);
  return (
    <>
      {next ? (
        <IslandCover
          title={t("inicio.titulo")}
          name={next.name}
          when={shortWhen(t, lang, next, now)}
          island={islands.get(next.id)}
          hour={eventHour(next, now)}
          inside={crowd?.entered}
          waiting={crowd && waitingOf(crowd)}
          stamp={free.has(next.id) && <span className="free-stamp">{t("album.gratis")}</span>}
          action={
            <IslandLink className="boton boton-primario island-cover-link" href={`/e/${next.slug}`} prefetch>
              {t("album.vamos")} <span className="oculto-visual">{next.name}</span>
            </IslandLink>
          }
        />
      ) : (
        <EmptyCover title={t("inicio.vacio")} action={canBuild && <BotonEnlace href="/admin/nuevo">{t("album.armar")}</BotonEnlace>} />
      )}
      <SceneMore className="album-more">
        {rows.map(({ title, events }, i) => (
          <IslandGrid key={title} title={title}>
            {events.map(tile)}
            {/* El lugar para el tuyo va al final de la primera fila. */}
            {canBuild && i === 0 && <BuildTile t={t} />}
          </IslandGrid>
        ))}
        <InstallRumbo />
        <nav className="album-doors" aria-label={t("inicio.operacion")}>
          {/* El permiso de cámara de /scan requiere cargar un documento nuevo. */}
          <a className="toca" href="/scan">
            <Icon name="pass" />
            {t("album.escaner")}
          </a>
          <Link className="toca" href="/admin" prefetch={false}>
            <Icon name="gate" />
            {t("album.panel")}
          </Link>
        </nav>
      </SceneMore>
    </>
  );
}
