// Un evento que armás, en el álbum: lleva a su panel, o a seguir armándolo si es un borrador. En la esquina se copia su enlace.
import type { EventIsland } from "@/components/world/cover/event-island.ts";
import type { Lang, T } from "@/i18n/index.ts";
import type { MyEvent } from "@/server/cuenta.ts";
import { eventHour } from "./hour.ts";
import { IslandTile } from "./IslandGrid.tsx";
import { ShareEvent } from "./ShareEvent.tsx";
import { shelve } from "./shelf.ts";
import { shortWhen } from "./when.ts";

export function panelOf({ slug, published }: MyEvent["event"]): string {
  const panel = `/admin/${encodeURIComponent(slug)}`;
  return published ? panel : `${panel}/armar`;
}

/** El que sigue, los que vienen y los que pasaron, en una sola fila. */
export function inOrder(events: readonly MyEvent[], now: number): MyEvent[] {
  const { next, also, later, past } = shelve(events, ({ event }) => event, now);
  return [...(next ? [next] : []), ...also, ...later, ...past];
}

interface OwnTileProps extends MyEvent {
  t: T;
  lang: Lang;
  now: number;
  island: EventIsland | undefined;
}

export function OwnTile({ t, lang, now, event, coorganizes, island }: OwnTileProps) {
  const when = <span data-dato>{shortWhen(t, lang, event, now)}</span>;
  return (
    <IslandTile
      href={panelOf(event)}
      name={event.name}
      line={!event.published ? t("album.borrador") : coorganizes ? t("panel.cuenta.coorganizas") : when}
      island={island}
      hour={event.published ? eventHour(event, now) : null}
      corner={event.published && <ShareEvent slug={event.slug} name={event.name} />}
    />
  );
}
