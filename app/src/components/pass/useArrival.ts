"use client";
// La llegada: la credencial está de noche hasta que el servidor dice que la puerta la leyó, y entonces amanece. Pasa una sola vez.
// Primero sale el día desde el centro de la brújula, con el QR en su lugar y legible; después el QR cae, y es el puente por el que
// cruza la persona. Acá está el orden; cómo se mueve cada cosa, en pass.css.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { isStill, tick, wave, whenWatched } from "@/components/scene/camera.ts";

/**
 * - night: todavía no entró.
 * - dawn: ya es de día, y el QR sigue en su lugar.
 * - crossing: cae el puente y la persona cruza.
 * - inside: ya está adentro, y todo quieto.
 */
export type Phase = "night" | "dawn" | "crossing" | "inside";

/** Si ya había entrado al abrir la página, se ve un momento la noche antes de que amanezca. */
const NIGHT_MS = 700;
/** Un respiro entre que se hizo de día y que cae el puente. */
const BREATH_MS = 300;
/** Desde que cae el puente hasta que la persona pisa, y hasta que todo queda quieto. pass.css cuenta lo mismo. */
const LANDING_MS = 880;
const CROSSING_MS = 2100;
/** Lo que se mira la isla antes de que el QR se levante solo, donde hay que mostrarlo en las mesas. */
const LOOKS_AROUND_MS = 4000;
/** Lo que siente la mano: el puente, y los dos pies. */
const BRIDGE_TICK = 26;
const LANDING_TICKS = [34, 70, 60];

/** Sin movimiento no hay nada que esperar. */
const pause = (ms: number) => new Promise<void>((done) => (isStill() ? done() : setTimeout(done, ms)));

/** Con la página tapada nadie lo vería: espera a que se la mire. */
const whenSeen = () => new Promise<void>((done) => void whenWatched(0, done));

interface ArrivalOptions {
  checkedIn: boolean;
  /** La puerta ya la leyó, pero este navegador la dejó de noche. */
  opensAtNight: boolean;
  /** Dónde queda el QR una vez adentro: levantado, para mostrarlo en las mesas, o de puente. */
  restsUp: boolean;
  /** Si al amanecer el puente cae solo. */
  crosses: () => boolean;
  /** La brújula: de su centro sale el día. */
  dial: RefObject<HTMLElement | null>;
}

export interface ArrivalState {
  phase: Phase;
  /** El QR está levantado, adentro de la brújula. */
  isUp: boolean;
  /** Ya pisó: el número cambia y se prenden las luces. */
  hasLanded: boolean;
  /** Llegó con la página abierta. Al volver a abrirla ya no es noticia. */
  isNews: boolean;
  /** Levanta el QR o lo vuelve a bajar. De noche está siempre levantado. */
  flip: () => void;
  /** Que el QR se quede donde está: la persona lo movió, o está con otra cosa. */
  keep: () => void;
}

export function useArrival({ checkedIn, opensAtNight, restsUp, crosses, dial }: ArrivalOptions): ArrivalState {
  const isLate = checkedIn && opensAtNight;
  const isIn = checkedIn && !isLate;
  const [phase, setPhase] = useState<Phase>(isIn ? "inside" : "night");
  const [isUp, setUp] = useState(!isIn || restsUp);
  const [hasLanded, setLanded] = useState(isIn);
  const [openedInside] = useState(isIn);
  const hasStarted = useRef(isIn);
  const willCross = useRef(crosses);
  willCross.current = crosses;

  useEffect(() => {
    if (!checkedIn || hasStarted.current) return;
    hasStarted.current = true;
    const arrive = async () => {
      if (isLate) await pause(NIGHT_MS);
      await whenSeen();
      await wave(() => setPhase("dawn"), dial.current ?? document.body);
      if (willCross.current()) {
        await pause(BREATH_MS);
        setPhase("crossing");
        setUp(false);
        tick(BRIDGE_TICK);
        await pause(LANDING_MS);
      }
      setLanded(true);
      tick(LANDING_TICKS);
      await pause(CROSSING_MS - LANDING_MS);
      setPhase("inside");
    };
    void arrive();
  }, [checkedIn, isLate, dial]);

  // Ya cruzó: el QR vuelve solo a su lugar, para la mesa que sigue. Después de un rato, o apenas la persona guarda el celular.
  const isKept = useRef(false);
  const comesBack = restsUp && phase === "inside";
  useEffect(() => {
    if (!comesBack) return;
    const rise = () => {
      if (!isKept.current) setUp(true);
    };
    const timer = setTimeout(rise, LOOKS_AROUND_MS);
    document.addEventListener("visibilitychange", rise);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", rise);
    };
  }, [comesBack]);

  const keep = useCallback(() => void (isKept.current = true), []);
  const flip = useCallback(() => {
    keep();
    setUp((up) => !up);
  }, [keep]);
  return { phase, isUp, hasLanded, isNews: hasLanded && !openedInside, flip, keep };
}
