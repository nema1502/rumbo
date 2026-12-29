// La pantalla de /admin para quien ya entró: el evento que sigue de los que arma, con la puerta de su panel, y los demás abajo. Donde
// no hay cuentas, los de todo el servidor. Es también Mi cuenta para quien solo arma eventos, con ella parada en la tapa.
import type { ReactNode } from "react";
import { SceneMore } from "@/components/scene/Scene.tsx";
import { CopiarEnlaceDelEvento } from "@/components/panel/EnlaceDelEvento.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import type { EventIsland } from "@/components/world/cover/event-island.ts";
import type { Lang, T } from "@/i18n/index.ts";
import type { MyEvent } from "@/server/cuenta.ts";
import { EmptyCover } from "./EmptyCover.tsx";
import { eventHour } from "./hour.ts";
import { IslandCover } from "./IslandCover.tsx";
import { BuildTile, IslandGrid } from "./IslandGrid.tsx";
import { inOrder, OwnTile, panelOf } from "./OwnTile.tsx";
import { shortWhen } from "./when.ts";

interface OrganizerAlbumProps {
  t: T;
  lang: Lang;
  now: number;
  events: readonly MyEvent[];
  islands: ReadonlyMap<string, EventIsland>;
  /** Si en este servidor se puede armar uno nuevo. */
  canBuild?: boolean;
  /** Quien entró, parada en la tapa. Solo en su cuenta. */
  stamp?: ReactNode;
  /** Quién entró, su cuenta y cómo salir. */
  account: ReactNode;
}

export function OrganizerAlbum({ t, lang, now, events, islands, canBuild = true, stamp, account }: OrganizerAlbumProps) {
  const [cover, ...others] = inOrder(events, now);
  if (!cover) {
    return (
      <>
        <EmptyCover
          title={t("album.vacio")}
          stamp={stamp}
          action={
            canBuild && (
              <BotonEnlace href="/admin/nuevo" grande>
                {t("album.armar")}
              </BotonEnlace>
            )
          }
        />
        <SceneMore className="album-more">{account}</SceneMore>
      </>
    );
  }
  const { event } = cover;
  return (
    <>
      <IslandCover
        title={t("panel.cuenta.misEventos")}
        name={event.name}
        when={event.published ? shortWhen(t, lang, event, now) : t("album.borrador")}
        island={islands.get(event.id)}
        hour={event.published ? eventHour(event, now) : null}
        stamp={stamp}
        action={
          <>
            <BotonEnlace href={panelOf(event)} grande prefetch={false}>
              {t(event.published ? "panel.cuenta.abrirPanel" : "panel.cuenta.seguirArmando")}
            </BotonEnlace>
            {event.published && <CopiarEnlaceDelEvento slug={event.slug} nombre={event.name} />}
          </>
        }
      />
      <SceneMore className="album-more">
        {(others.length > 0 || canBuild) && (
          <IslandGrid title={t(others.length > 0 ? "album.organizas" : "album.mas")}>
            {others.map((own) => (
              <OwnTile key={own.event.id} t={t} lang={lang} now={now} island={islands.get(own.event.id)} {...own} />
            ))}
            {canBuild && <BuildTile t={t} />}
          </IslandGrid>
        )}
        {account}
      </SceneMore>
    </>
  );
}
