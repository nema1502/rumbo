"use client";
// La isla de un evento en la pantalla: mientras se arma, y el día que pasa. Es la puerta de entrada al mundo: quien arma
// (components/world/build) y quien proyecta (components/world/live) usan este componente y no saben con qué se dibuja.
import { memo, useEffect, useMemo, useRef } from "react";
import { FlatMap, FlatSky } from "./FlatMap.tsx";
import type { FlatLight } from "./flat/palette.ts";
import { buoyBox, placeBox } from "./flat/view.ts";
import { PlaceSigns, type Sign } from "./PlaceSigns.tsx";
import { newsBetween, placeCounts } from "./totals.ts";
import { PLACE_IDS, type OptionalPlaceId, type WorldProps, type WorldState } from "./types.ts";

/** El dibujo se rehace solo si cambió algo suyo: escribir el nombre del evento no tiene por qué redibujar la isla. */
const Drawing = memo(FlatMap);
const Backdrop = memo(FlatSky);

/** El dibujo tiene dos luces. El amanecer y el atardecer los hace el motor. */
const lightAt = (hour: number): FlatLight => (hour % 24 >= 6.5 && hour % 24 < 18.5 ? "day" : "night");

const isOptional = (id: string): id is OptionalPlaceId => id !== "gate";

/**
 * Avisa lo que se ve. Sin motor nadie camina hasta la mesa: lo que llega ya está mostrado, y las noticias salen de
 * comparar un total con el anterior.
 */
function useNews({ state, onNews, onShown }: Pick<WorldProps, "state" | "onNews" | "onShown">): void {
  const last = useRef<WorldState | null>(null);
  const listeners = useRef({ onNews, onShown });
  useEffect(() => {
    listeners.current = { onNews, onShown };
  });
  useEffect(() => {
    if (!state) return;
    const before = last.current;
    last.current = state;
    // Al abrir la pantalla no hay noticias: lo que ya pasó, ya pasó.
    if (before) for (const news of newsBetween(before, state)) listeners.current.onNews?.(news);
    listeners.current.onShown?.(state);
  }, [state]);
}

export function World(props: WorldProps) {
  const { mode, look, places, capacity, hour, state, frame, selected = null, label, onPlace } = props;
  const building = mode === "build";
  const open = props.open ?? !building;
  const light = lightAt(hour);
  useNews(props);

  const offered = useMemo(() => (building ? PLACE_IDS.filter(isOptional).filter((id) => !places.includes(id)) : []), [building, places]);
  const counts = state && !building ? placeCounts(state) : {};
  const signs = PLACE_IDS.flatMap((id): Sign[] => {
    if (id === "gate" || places.includes(id)) return [{ id, box: placeBox(id), count: counts[id] }];
    return building ? [{ id, box: buoyBox(id), offered: true }] : [];
  });

  // El motor entra acá: dibuja en un lienzo encima del dibujo, con la misma información, y cuando mostró su primer cuadro
  // el dibujo se retira. Los carteles son los mismos y solo cambia de dónde sale la caja de cada uno.
  return (
    <div className="world">
      <Backdrop look={look} light={light} />
      <div className="world-frame" style={frame && { left: frame.x, top: frame.y, width: frame.width, height: frame.height }}>
        <div className="world-paper">
          <Drawing
            look={look}
            places={places}
            offered={offered}
            inside={building ? 0 : (state?.entered ?? 0)}
            waiting={building || !state ? capacity : Math.max(0, state.registered - state.entered)}
            painted={open}
            open={open}
            next={selected}
            light={light}
            label={label}
          />
          <PlaceSigns signs={signs} selected={selected} onPlace={onPlace} />
        </div>
      </div>
    </div>
  );
}
