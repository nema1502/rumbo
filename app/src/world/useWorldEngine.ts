// El motor adentro de React: cuándo se baja, cómo se entera de lo que cambia y cuándo se suelta. Nadie más lo importa.
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import type { WorldEngine, WorldEvent, WorldSetup } from "./engine/index.ts";
import { hasGraphicsCard } from "./graphics.ts";
import type { Rect, Sight } from "./types.ts";

export interface EngineInputs extends WorldSetup {
  frame: Rect | null;
  panels: readonly Rect[];
  selected: Sight | null;
  party: boolean;
  /** Lo que dice el lector de pantalla: qué es, y cómo se la mueve con el teclado. */
  label: string;
  help: string;
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function watchMotion(onChange: () => void): () => void {
  const query = matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** La persona pidió menos movimiento en su equipo. */
export const useStill = (): boolean =>
  useSyncExternalStore(
    watchMotion,
    () => matchMedia(REDUCED_MOTION).matches,
    () => false,
  );

const loadEngine = () => import("./engine/index.ts");

/** Si pidió gastar pocos datos, el motor se baja recién cuando hace falta. */
const savesData = (): boolean => "connection" in navigator && (navigator.connection as { saveData?: boolean } | undefined)?.saveData === true;

/**
 * Baja el motor antes de que haga falta, cuando la página ya no tiene nada mejor que hacer: así, al elegir un evento, la isla
 * aparece en el momento. Devuelve cómo arrepentirse.
 */
export function warmUpEngine(): () => void {
  if (savesData()) return () => {};
  const load = () => {
    // Si ahora no se puede, se vuelve a pedir cuando haga falta.
    if (hasGraphicsCard()) loadEngine().then(({ loadWorlds }) => loadWorlds()).catch(() => {});
  };
  if (!("requestIdleCallback" in window)) {
    const timer = setTimeout(load, 600);
    return () => clearTimeout(timer);
  }
  const request = requestIdleCallback(load, { timeout: 2000 });
  return () => cancelIdleCallback(request);
}

interface EngineInReact {
  /** El motor, desde que mostró su primer cuadro. */
  engine: WorldEngine | null;
  /** Todavía se está bajando, o preparando. Si es falso y no hay motor, queda el dibujo: no hay placa, o la máquina no llegó. */
  isComing: boolean;
}

export function useWorldEngine(host: RefObject<HTMLElement | null>, inputs: EngineInputs, onEvent: (event: WorldEvent) => void): EngineInReact {
  const [engine, setEngine] = useState<WorldEngine | null>(null);
  const [isComing, setComing] = useState(true);
  const [gaveUp, setGaveUp] = useState(false);
  const latest = useRef({ inputs, onEvent });
  useEffect(() => {
    latest.current = { inputs, onEvent };
  });

  const { mode, look } = inputs;
  // Crear y soltar van en el mismo efecto: en desarrollo React lo corre dos veces, y al salir hay que devolver la placa.
  useEffect(() => {
    const box = host.current;
    if (!box) return;
    if (gaveUp || !hasGraphicsCard()) return setComing(false);
    setComing(true);
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    box.append(canvas);

    let left = false;
    let running: WorldEngine | null = null;
    const hear = (event: WorldEvent): void => {
      if (left) return;
      if (event.kind === "gaveUp") setGaveUp(true);
      else latest.current.onEvent(event);
    };
    const start = async (): Promise<void> => {
      const { createWorld } = await loadEngine();
      if (left) return;
      running = await createWorld(canvas, latest.current.inputs, hear);
      if (left) return running.close();
      setEngine(running);
      setComing(false);
    };
    start().catch(() => {
      if (!left) setGaveUp(true);
    });

    return () => {
      left = true;
      running?.close();
      if (document.activeElement === canvas) box.focus();
      canvas.remove();
      setEngine(null);
    };
  }, [host, gaveUp, mode, look.theme]);

  useUpdates(engine, host, inputs);
  return { engine, isComing };
}

/** Le pasa al motor lo que cambió, y nada más. */
function useUpdates(engine: WorldEngine | null, host: RefObject<HTMLElement | null>, inputs: EngineInputs): void {
  const { name, look, city, capacity, hour, places, options, open, state, still, frame, panels, selected, party, midnight, label, help } = inputs;
  useEffect(() => engine?.setPlaces(places), [engine, places]);
  useEffect(() => engine?.setOptions(options), [engine, options]);
  useEffect(() => engine?.dress(name, look), [engine, name, look]);
  useEffect(() => engine?.setCity(city), [engine, city]);
  useEffect(() => engine?.setCapacity(capacity), [engine, capacity]);
  useEffect(() => engine?.setHour(hour), [engine, hour]);
  useEffect(() => engine?.setStill(still), [engine, still]);
  useEffect(() => engine?.select(selected), [engine, selected]);
  useEffect(() => engine?.setPanels(panels), [engine, panels]);
  useEffect(() => {
    if (open) engine?.open();
  }, [engine, open]);
  useEffect(() => {
    if (state) engine?.receive(state);
  }, [engine, state]);
  useEffect(() => {
    if (party) engine?.celebrate();
  }, [engine, party]);
  useEffect(() => engine?.setMidnight(midnight), [engine, midnight]);
  useEffect(() => {
    const canvas = host.current?.querySelector("canvas");
    canvas?.setAttribute("aria-label", label);
    canvas?.setAttribute("aria-description", help);
  }, [engine, host, label, help]);

  // Quien mide sus paneles manda un rectángulo nuevo cada vez, aunque diga lo mismo.
  const { x = 0, y = 0, width = 0, height = 0 } = frame ?? {};
  const framed = frame !== null;
  useEffect(() => engine?.setFrame(framed ? { x, y, width, height } : null), [engine, framed, x, y, width, height]);

  useEffect(() => {
    const box = host.current;
    if (!engine || !box) return;
    const observer = new ResizeObserver(() => engine.resize());
    observer.observe(box);
    return () => observer.disconnect();
  }, [engine, host]);
}
