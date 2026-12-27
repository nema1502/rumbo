"use client";
// La isla de un evento en la pantalla: mientras se arma, y el día que pasa. Es la puerta de entrada al mundo: quien arma
// (components/world/build) y quien proyecta (components/world/live) usan este componente y no saben con qué se dibuja.
//
// Primero sale el dibujo, que viaja con la página y se ve al instante. Si el equipo tiene placa de video, el motor se baja
// aparte y, cuando mostró su primer cuadro, uno se funde con el otro. Si no la tiene, o la máquina no llega, queda el
// dibujo, con los mismos números. Los carteles son siempre los mismos botones: el foco no se pierde al cambiar.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import type { WorldEvent } from "./engine/index.ts";
import { FlatMap, FlatSky } from "./FlatMap.tsx";
import type { FlatLight } from "./flat/palette.ts";
import { buoyBox, placeBox } from "./flat/view.ts";
import { PlaceSigns, type Sign } from "./PlaceSigns.tsx";
import { newsBetween, placeCounts } from "./totals.ts";
import { PLACE_IDS, type OptionalPlaceId, type PlaceId, type WorldProps, type WorldState } from "./types.ts";
import type { Pin } from "./usePinned.ts";
import { useStill, useWorldEngine } from "./useWorldEngine.ts";
import { VoteColumns } from "./VoteColumns.tsx";

/** El dibujo se rehace solo si cambió algo suyo: escribir el nombre del evento no tiene por qué redibujar la isla. */
const Drawing = memo(FlatMap);
const Backdrop = memo(FlatSky);

/** Lo que tarda el dibujo en fundirse con el motor. Es la transición de world.css, con un poco de aire. */
const FADE_MS = 520;

/** El dibujo tiene dos luces. El amanecer y el atardecer los hace el motor. */
export const lightAt = (hour: number): FlatLight => (hour % 24 >= 6.5 && hour % 24 < 18.5 ? "day" : "night");

const isOptional = (id: string): id is OptionalPlaceId => id !== "gate";

type VoteOptions = Extract<WorldEvent, { kind: "results" }>["options"];

/**
 * Avisa lo que se ve. Sin motor nadie camina hasta la mesa: lo que llega ya está mostrado, y las noticias salen de
 * comparar un total con el anterior. Con motor (`paused`) avisa él, cuando cada cosa termina de pasar.
 */
function useNews({ state, onNews, onShown }: Pick<WorldProps, "state" | "onNews" | "onShown">, paused: boolean): void {
  const last = useRef<WorldState | null>(null);
  const listeners = useRef({ onNews, onShown, paused });
  useEffect(() => {
    listeners.current = { onNews, onShown, paused };
  });
  useEffect(() => {
    if (!state) return;
    const before = last.current;
    last.current = state;
    if (listeners.current.paused) return;
    // Al abrir la pantalla no hay noticias: lo que ya pasó, ya pasó.
    if (before) for (const news of newsBetween(before, state)) listeners.current.onNews?.(news);
    listeners.current.onShown?.(state);
  }, [state]);
}

/** Lo que el motor va diciendo y la página muestra: los números que ya se vieron, el resultado y dónde está el ratón. */
function useEngineNotes({ onPlace, onNews, onShown }: Pick<WorldProps, "onPlace" | "onNews" | "onShown">) {
  const [shown, setShown] = useState<WorldState | null>(null);
  const [voteOptions, setVoteOptions] = useState<VoteOptions>(null);
  const [hovered, setHovered] = useState<PlaceId | null>(null);
  const hear = useCallback(
    (event: WorldEvent) => {
      if (event.kind === "place") onPlace?.(event.id);
      if (event.kind === "news") onNews?.(event.news);
      if (event.kind === "hover") setHovered(event.id);
      if (event.kind === "results") setVoteOptions(event.options);
      if (event.kind !== "shown") return;
      setShown(event.state);
      onShown?.(event.state);
    },
    [onPlace, onNews, onShown],
  );
  return { shown, voteOptions, hovered, hear };
}

/** Verdadero un rato después de que lo es `value`, y falso enseguida. */
function useDelayed(value: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!value) return setLate(false);
    const timer = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return value && late;
}

export function World(props: WorldProps) {
  const { mode, name, city, look, places, options, capacity, hour, frame, selected = null, label, onPlace } = props;
  const t = useT();
  const building = mode === "build";
  const open = props.open ?? !building;
  const state = props.state ?? null;
  const light = lightAt(hour);

  const { shown, voteOptions, hovered, hear } = useEngineNotes(props);
  const canvasBox = useRef<HTMLDivElement>(null);
  const still = useStill() || props.still === true;
  // Se ofrece lo que falta solo donde se lo puede tocar: mientras se publica, la isla se mira.
  const offering = building && onPlace !== undefined;
  const setup = { mode, name, city, look, capacity, hour, places, options, open, state, still, offering };
  const around = { frame: frame ?? null, selected, label, help: t("mundo.motor.teclas") };
  const engine = useWorldEngine(canvasBox, { ...setup, ...around }, hear);
  useNews(props, engine !== null);

  // Mientras se funden, los carteles siguen en el dibujo. Después los lleva el motor.
  const settled = useDelayed(engine !== null, FADE_MS);
  const pin = useMemo<Pin | undefined>(
    () => (engine && settled ? (target, element) => engine.pin(target, element) : undefined),
    [engine, settled],
  );

  const offered = useMemo(
    () => (offering ? PLACE_IDS.filter(isOptional).filter((id) => !places.includes(id)) : []),
    [offering, places],
  );
  // Con el motor, un número espera a la persona que lo hace subir.
  const totals = (engine && shown) ?? state;
  // Con el resultado de la votación a la vista, sobran los demás números.
  const counts = totals && !building && !voteOptions ? placeCounts(totals) : {};
  const signs = PLACE_IDS.flatMap((id): Sign[] => {
    if (id === "gate" || places.includes(id)) return [{ id, box: placeBox(id), count: counts[id] }];
    return offering ? [{ id, box: buoyBox(id), offered: true }] : [];
  });

  return (
    <div className="world" data-engine={settled ? "on" : engine ? "arriving" : undefined}>
      <Backdrop look={look} light={light} />
      <div className="world-frame" style={frame && { left: frame.x, top: frame.y, width: frame.width, height: frame.height }}>
        <div className="world-paper">
          {!settled && (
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
          )}
          <PlaceSigns signs={signs} theme={look.theme} selected={selected} hovered={hovered} pin={pin} onPlace={onPlace} />
        </div>
      </div>
      <div className="world-canvas" ref={canvasBox} tabIndex={-1} />
      {pin && voteOptions && <VoteColumns options={voteOptions} pin={pin} />}
    </div>
  );
}
