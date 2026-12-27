"use client";
// El camino de quien asiste, debajo de su QR: los lugares del evento que le tocan, unidos por un sendero que se pinta a
// medida que pasa por cada uno. No le pide nada al servidor: usa lo que la credencial y sus tarjetas ya traen.
import { useEffect, useMemo, useState } from "react";
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useT } from "@/i18n/client.tsx";
import { paintFor } from "@/world/flat/palette.ts";
import { placeKey } from "@/world/places.ts";
import "@/world/world.css";
import { useCardNews } from "./card-news.ts";
import "./path.css";
import { PathDetail } from "./PathDetail.tsx";
import { PathGround } from "./PathGround.tsx";
import { PathStop } from "./PathStop.tsx";
import { STOP_IDS, pathOf, pathProgress, type CardTopic, type PassDay, type PassPathData, type Stop, type StopId } from "./stops.ts";
import { tellingOf } from "./telling.ts";
import { BOARD_WIDTH, trackFor } from "./track.ts";
import { useFreshStops } from "./useFreshStops.ts";

const CARDS: readonly CardTopic[] = ["booths", "team", "vote"];

/** Lo que dice la credencial de su día, con lo último que contó cada tarjeta. */
function usePassDay({ booths, team, vote, isOver }: PassPathData): PassDay {
  const { checkedIn, benefits, visit } = useEstadoCredencial();
  const news = useCardNews();
  return useMemo(
    () => ({ checkedIn, isCounted: Boolean(visit), benefits, booths, team, vote, isOver, ...news, cards: CARDS.filter((topic) => topic in news) }),
    [checkedIn, visit, benefits, booths, team, vote, isOver, news],
  );
}

export function PassPath(data: PassPathData) {
  const t = useT();
  const day = usePassDay(data);
  const path = useMemo(() => pathOf(day), [day]);
  const { stops, walked, next } = path;
  const { isAwake, fresh } = useFreshStops(stops);
  const [asked, setAsked] = useState<StopId | null>(null);
  // Cuando se pinta una parada, lo que importa vuelve a ser la que sigue.
  useEffect(() => setAsked(null), [walked, next]);

  // Con una sola parada, la puerta, no hay camino que mostrar.
  if (stops.length < 2) return null;
  const { look } = data;
  const c = paintFor(look, "auto");
  const track = trackFor(stops.length);
  const { visited, total } = pathProgress(path);
  // Sin nada que la espere, se cuenta la que viene en el sendero; y si el evento ya pasó, la última que visitó.
  const shown = stops.find(({ id }) => id === (asked ?? next)) ?? stops[day.isOver ? walked - 1 : walked] ?? stops.at(-1)!;
  const shortName = (id: StopId) => t(placeKey(id, "corto"));
  const telling = (stop: Stop) => tellingOf(stop, day, stop.id === next);
  const statusOf = (stop: Stop) => {
    const { key, vars } = telling(stop).status;
    return t(key, vars);
  };
  // En la página van siempre en el mismo orden, y cambia dónde se las ve: si una se adelanta en el sendero, el foco sigue
  // en su lugar.
  const placed = stops
    .map((stop, i) => ({ stop, point: track.stops[i]! }))
    .sort((a, b) => STOP_IDS.indexOf(a.stop.id) - STOP_IDS.indexOf(b.stop.id));

  return (
    <section className="path" aria-labelledby="path-title" data-awake={isAwake || undefined}>
      <header className="path-header">
        <h2 id="path-title">{t("mundo.camino.titulo")}</h2>
        <span>{t("mundo.camino.avance", { n: visited, total })}</span>
      </header>
      <div className="path-board flat" data-world={look.theme} data-accent={look.accent} style={{ aspectRatio: `${BOARD_WIDTH} / ${track.height}` }}>
        <PathGround c={c} look={look} track={track} walked={walked} />
        <ul className="path-places">
          {placed.map(({ stop, point }) => (
            <PathStop
              key={stop.id}
              c={c}
              emblem={look.emblem}
              stop={stop}
              at={{ left: `${(point.x / BOARD_WIDTH) * 100}%`, top: `${(point.y / track.height) * 100}%` }}
              isNext={stop.id === next}
              isSelected={stop.id === shown.id}
              isFresh={fresh.includes(stop.id)}
              hasCoin={stop.id === "gate" && day.isCounted}
              name={shortName(stop.id)}
              status={statusOf(stop)}
              onSelect={() => setAsked(stop.id)}
            />
          ))}
        </ul>
      </div>
      <div role="status">
        {fresh.map((id) => (
          <span key={id} className="oculto-visual">
            {t("mundo.camino.pintada", { lugar: shortName(id) })}
          </span>
        ))}
        <PathDetail t={t} stop={shown} telling={telling(shown)} />
      </div>
    </section>
  );
}
