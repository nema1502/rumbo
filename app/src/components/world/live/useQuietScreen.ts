// La pared: a pantalla completa, y sin los botones cuando nadie mueve el ratón.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/** Lo que se espera sin que nadie toque nada para esconder los botones. */
const IDLE_MS = 4000;
const SIGNS_OF_LIFE = ["pointermove", "pointerdown", "keydown"] as const;

/** Verdadero cuando hace un rato que nadie mueve el ratón ni toca una tecla. */
export function useIdle(): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE_MS);
    };
    wake();
    for (const sign of SIGNS_OF_LIFE) window.addEventListener(sign, wake);
    return () => {
      clearTimeout(timer);
      for (const sign of SIGNS_OF_LIFE) window.removeEventListener(sign, wake);
    };
  }, []);
  return idle;
}

function watchFullscreen(onChange: () => void): () => void {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}

/** `available` es falso donde el navegador no deja, como en un iPhone. */
export function useFullscreen(): { available: boolean; on: boolean; toggle(): void } {
  const on = useSyncExternalStore(
    watchFullscreen,
    () => document.fullscreenElement !== null,
    () => false,
  );
  const [available, setAvailable] = useState(false);
  useEffect(() => setAvailable(document.fullscreenEnabled), []);
  const toggle = useCallback(() => {
    // Si el navegador dice que no, la pantalla queda como estaba.
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    change.catch(() => undefined);
  }, []);
  return { available, on, toggle };
}
