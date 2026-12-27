"use client";
// El camino de quien asiste, debajo de su QR: los lugares del evento que le tocan, unidos por un sendero que se pinta a
// medida que pasa por cada uno. No le pide nada al servidor: usa lo que la credencial y sus tarjetas ya traen.
import { useEffect, useMemo, useRef, useState } from "react";
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useT } from "@/i18n/client.tsx";
import { paintFor } from "@/world/flat/palette.ts";
import { placeKey } from "@/world/places.ts";
import type { WorldLook } from "@/world/types.ts";
import "@/world/world.css";
import { useCardNews } from "./card-news.ts";
import "./path.css";
import { PathDetail, stopStatus } from "./PathDetail.tsx";
import { PathGround } from "./PathGround.tsx";
import { PathStop } from "./PathStop.tsx";
import { STOP_IDS, pathOf, pathProgress, type PassDay, type Path, type StopId } from "./stops.ts";
import { BOARD_WIDTH, trackFor } from "./track.ts";

/** Lo que el servidor le da al camino. Lo demás ya está en la credencial. */
export interface PassPathData extends Pick<PassDay, "booths" | "team" | "vote"> {
  look: WorldLook;
}

/** Al abrir, las tarjetas terminan de decir lo suyo: ese primer rato es ponerse al día, no algo que acaba de pasar. */
const SETTLING_MS = 1500;
/** Cuánto dura el festejo de una parada recién pintada. */
const FRESH_MS = 1400;

/** Las paradas que se acaban de pintar con la credencial abierta. Lo que ya estaba hecho al abrirla no se festeja. */
function useFreshStops({ stops }: Path): { isAwake: boolean; fresh: readonly StopId[] } {
  const [isAwake, setAwake] = useState(false);
  const [fresh, setFresh] = useState<readonly StopId[]>([]);
  const before = useRef<Map<StopId, number> | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setAwake(true), SETTLING_MS);
    return () => clearTimeout(timer);
  }, []);
  const used = stops.map((stop) => `${stop.id}:${stop.used}`).join(" ");
  useEffect(() => {
    const now = new Map(used.split(" ").map((entry): [StopId, number] => [entry.split(":")[0] as StopId, Number(entry.split(":")[1])]));
    const last = before.current;
    before.current = now;
    if (!last || !isAwake) return;
    const grown = [...now].filter(([id, count]) => count > (last.get(id) ?? 0)).map(([id]) => id);
    if (grown.length === 0) return;
    setFresh(grown);
    const timer = setTimeout(() => setFresh([]), FRESH_MS);
    return () => clearTimeout(timer);
  }, [used, isAwake]);
  return { isAwake, fresh };
}

export function PassPath({ look, booths, team, vote }: PassPathData) {
  const t = useT();
  const { checkedIn, benefits } = useEstadoCredencial();
  const news = useCardNews();
  const day = useMemo(() => ({ checkedIn, benefits, booths, team, vote, ...news }), [checkedIn, benefits, booths, team, vote, news]);
  const path = useMemo(() => pathOf(day), [day]);
  const { isAwake, fresh } = useFreshStops(path);
  const [asked, setAsked] = useState<StopId | null>(null);
  const { stops, walked, next } = path;
  // Cuando se pinta una parada, lo que importa vuelve a ser lo que sigue.
  useEffect(() => setAsked(null), [walked, next]);

  // Con una sola parada, la puerta, no hay camino que mostrar.
  if (stops.length < 2) return null;
  const c = paintFor(look, "auto");
  const track = trackFor(stops.length);
  const shown = stops.find(({ id }) => id === (asked ?? next)) ?? stops.at(-1)!;
  const { visited, total } = pathProgress(path);
  // En la página van siempre en el mismo orden, y lo que cambia es dónde se los ve: así el foco no se pierde cuando uno
  // se adelanta en el sendero.
  const placed = STOP_IDS.flatMap((id) => {
    const index = stops.findIndex((stop) => stop.id === id);
    return index < 0 ? [] : [{ stop: stops[index]!, point: track.stops[index]! }];
  });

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
              name={t(placeKey(stop.id, "corto"))}
              status={stopStatus(t, stop, stop.id === next)}
              onSelect={() => setAsked(stop.id)}
            />
          ))}
        </ul>
      </div>
      <div role="status">
        {fresh.map((id) => (
          <span key={id} className="oculto-visual">
            {t("mundo.camino.pintada", { lugar: t(placeKey(id, "corto")) })}
          </span>
        ))}
        <PathDetail t={t} day={day} stop={shown} isNext={shown.id === next} />
      </div>
    </section>
  );
}
