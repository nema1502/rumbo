"use client";
// La isla de un evento en la pantalla: mientras se arma, y el día que pasa. Es la puerta de entrada al mundo: quien arma
// (components/world/build) y quien proyecta (components/world/live) usan este componente y no saben con qué se dibuja.
//
// Primero sale el dibujo, que viaja con la página y se ve al instante. Si el equipo tiene placa de video, el motor se baja
// aparte y, cuando tiene su primer cuadro, se abre en un círculo desde el medio de la brújula: nunca se ven dos islas a la vez.
// Si no la tiene, si la máquina no llega o si se eligió el mapa simple (simple-map.ts), queda el dibujo, con los mismos números. Los
// carteles son siempre los mismos botones: el foco no se pierde al cambiar.
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useT } from "@/i18n/client.tsx";
import type { WorldEvent } from "./engine/index.ts";
import { FlatMap, FlatSky } from "./FlatMap.tsx";
import type { FlatLight } from "./flat/palette.ts";
import { buoyBox, placeBox } from "./flat/view.ts";
import { PlaceSigns, type Sign } from "./PlaceSigns.tsx";
import { newsBetween, placeCounts } from "./totals.ts";
import { PLACE_IDS, type MidnightNotice, type OptionalPlaceId, type PlaceId, type Rect, type ThemeId, type WorldProps, type WorldState } from "./types.ts";
import { useSimpleMap } from "./simple-map.ts";
import type { Pin } from "./usePinned.ts";
import { useStill, useWorldEngine } from "./useWorldEngine.ts";
import { FlatFireworks, FlatYear } from "./FlatMidnight.tsx";
import { Greeting } from "./Greeting.tsx";
import { VoteColumns } from "./VoteColumns.tsx";

/** El dibujo se rehace solo si cambió algo suyo: escribir el nombre del evento no tiene por qué redibujar la isla. */
const Drawing = memo(FlatMap);
const Backdrop = memo(FlatSky);

/** Lo que tarda en abrirse el círculo. Es la transición de world.css, con un poco de aire. */
const OPENING_MS = 760;
const NO_PANELS: readonly Rect[] = [];

/** Desde qué hora el cielo del motor es oscuro. Lo que empieza al atardecer se arma con el sol cayendo (engine/view/daylight.ts). */
const NIGHTFALL: Record<WorldProps["mode"], number> = { live: 18.9, build: 19.75 };

/** El dibujo tiene dos luces: el amanecer y el atardecer los hace el motor. */
export const lightAt = (hour: number, mode: WorldProps["mode"] = "live"): FlatLight => (hour >= 6 && hour < NIGHTFALL[mode] ? "day" : "night");

/** Con qué colores van los paneles que se apoyan en un mundo: en el espacio es siempre de noche, y en la isla manda la hora. */
export const panelLight = (theme: ThemeId, hour: number): FlatLight => (theme === "orbit" ? "night" : lightAt(hour));

/**
 * El mapa simple se arma de noche, a cualquier hora: el aro negro con sus marcas de oro y cada lugar prendido, como en la credencial
 * negra. Es cuando mejor se ve dibujada, y así elegirlo no es quedarse con la isla a medias.
 */
const SIMPLE_LIGHT: FlatLight = "eclipse";

/** Con qué colores va lo que se escribe directo sobre el cielo: con el cielo todavía rosa, las letras claras no se leen. */
export const skyLight = (theme: ThemeId, hour: number, mode: WorldProps["mode"]): FlatLight => (theme === "orbit" ? "night" : lightAt(hour, mode));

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
function useEngineNotes({ onPlace, onNews, onShown, onCloseUp }: Pick<WorldProps, "onPlace" | "onNews" | "onShown" | "onCloseUp">) {
  const [shown, setShown] = useState<WorldState | null>(null);
  const [voteOptions, setVoteOptions] = useState<VoteOptions>(null);
  const [hovered, setHovered] = useState<PlaceId | null>(null);
  const hear = useCallback(
    (event: WorldEvent) => {
      if (event.kind === "place") onPlace?.(event.id);
      if (event.kind === "news") onNews?.(event.news);
      if (event.kind === "hover") setHovered(event.id);
      if (event.kind === "closeUp") onCloseUp?.(event.place);
      if (event.kind === "results") {
        setVoteOptions(event.options);
        // Las columnas van en el cielo, sobre la votación: se las mira a pantalla entera.
        onCloseUp?.(event.options ? "vote" : null);
      }
      if (event.kind !== "shown") return;
      setShown(event.state);
      onShown?.(event.state);
    },
    [onPlace, onNews, onShown, onCloseUp],
  );
  return { shown, voteOptions, hovered, hear };
}

/** Avisa una vez, cuando ya se ve lo que se va a ver. */
function useSettledNotice(isSettled: boolean, onSettled: WorldProps["onSettled"]): void {
  const tell = useRef(onSettled);
  useEffect(() => {
    tell.current = onSettled;
  });
  useEffect(() => {
    if (isSettled) tell.current?.();
  }, [isSettled]);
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

/** Desde dónde se abre el motor: el medio del hueco donde está la isla. */
const openingFrom = (frame: Rect | undefined): CSSProperties | undefined =>
  frame && ({ "--world-x": `${frame.x + frame.width / 2}px`, "--world-y": `${frame.y + frame.height / 2}px` } as CSSProperties);

/** Cuánto hace que empezaron los fuegos cuando la página los muestra: quien llega tarde los encuentra donde van. */
const lateFor = (midnight: MidnightNotice | null): CSSProperties | undefined =>
  midnight?.phase === "fireworks" ? ({ "--late": `${-Math.max(0, midnight.since())}s` } as CSSProperties) : undefined;

/** Lo que cambia en el dibujo: los focos que quedan mientras se cuenta, o todo prendido desde las doce. */
function drawnMidnight(midnight: MidnightNotice | null): number | "lit" | null {
  if (!midnight || midnight.phase === "soon") return null;
  if (midnight.phase === "fireworks" || midnight.phase === "golden") return "lit";
  return Math.min(60, Math.ceil(-midnight.since()));
}

export function World(props: WorldProps) {
  const { mode, name, template, city, look, places, options, names, capacity, hour, frame, panels = NO_PANELS } = props;
  const { selected = null, party = false, midnight = null, label, onPlace } = props;
  const t = useT();
  const building = mode === "build";
  const open = props.open ?? !building;
  const state = props.state ?? null;
  const isSimple = useSimpleMap(mode) && building;
  const light = isSimple ? SIMPLE_LIGHT : lightAt(hour, mode);

  const { shown, voteOptions, hovered, hear } = useEngineNotes(props);
  const canvasBox = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const drawn = drawnMidnight(midnight);
  const isLit = drawn === "lit";
  const still = useStill() || props.still === true;
  // Se ofrece lo que falta solo donde se lo puede tocar: mientras se publica, la isla se mira.
  const offering = building && onPlace !== undefined;
  const setup = { mode, name, city, look, capacity, hour, places, options, open, state, still, offering, midnight };
  const around = { frame: frame ?? null, panels, selected, party, label, help: t("mundo.motor.teclas") };
  const { engine, isComing } = useWorldEngine(canvasBox, { ...setup, ...around }, hear);
  useNews(props, engine !== null);
  useSettledNotice(!isComing, props.onSettled);

  // Mientras se abre el motor, los carteles siguen en el dibujo. Después los lleva él.
  const settled = useDelayed(engine !== null, OPENING_MS);
  // Si el motor se rinde en plena medianoche, el dibujo sigue desde ese segundo.
  const late = useMemo(() => lateFor(midnight), [midnight, settled]);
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
    if (id === "gate" || places.includes(id)) return [{ id, box: placeBox(id), name: names?.[id], count: counts[id] }];
    return offering ? [{ id, box: buoyBox(id), offered: true }] : [];
  });
  const place = selected === "flag" ? null : selected;

  return (
    <div className="world" data-engine={settled ? "on" : engine ? "arriving" : undefined} data-midnight={midnight?.phase} data-simple={isSimple || undefined} style={{ ...openingFrom(frame), ...late }}>
      <Backdrop look={look} light={light} />
      {!settled && midnight && isLit && <FlatFireworks layer="sky" since={midnight.since} still={still} paper={paper} />}
      <div className="world-frame" style={frame && { left: frame.x, top: frame.y, width: frame.width, height: frame.height }}>
        <div className="world-paper" ref={paper}>
          {!settled && (
            <Drawing
              look={look}
              places={places}
              offered={offered}
              inside={building ? 0 : (state?.entered ?? 0)}
              characters={building ? undefined : state?.characters}
              waiting={building || !state ? capacity : Math.max(0, state.registered - state.entered)}
              painted={open}
              open={open}
              next={place}
              light={light}
              midnight={drawn}
              ringLights={isSimple || undefined}
              label={label}
            />
          )}
          {!settled && midnight && isLit && <FlatYear year={midnight.year} />}
          {!settled && midnight?.phase === "fireworks" && <Greeting since={midnight.since} />}
          <PlaceSigns signs={signs} theme={look.theme} template={template} selected={place} hovered={hovered} pin={pin} onPlace={onPlace} isRepeated={building} />
        </div>
      </div>
      {!settled && midnight && isLit && <FlatFireworks layer="ring" since={midnight.since} still={still} paper={paper} />}
      <div className="world-canvas" ref={canvasBox} tabIndex={-1} />
      {pin && voteOptions && <VoteColumns options={voteOptions} pin={pin} />}
      {pin && midnight?.phase === "fireworks" && <Greeting since={midnight.since} pin={pin} />}
    </div>
  );
}
