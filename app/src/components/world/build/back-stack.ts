"use client";
// El botón "atrás" del celular cierra lo que está abierto encima de la isla, como en una app, en vez de salir de ella. Cada cosa
// que se abre suma una entrada al historial, y "atrás" se lleva la última.
import { useEffect, useLayoutEffect, useRef } from "react";

interface Layer {
  close(): void;
}

/** Lo que está abierto, de abajo hacia arriba. */
const layers: Layer[] = [];
/** Cuántos pasos atrás dio la pantalla misma, al cerrar algo con su botón: esos no cierran nada más. */
let ownSteps = 0;

function goBack(): void {
  if (ownSteps > 0) {
    ownSteps--;
    return;
  }
  layers.pop()?.close();
}

/** Mientras `isOpen`, "atrás" llama a `close`. */
export function useBackToClose(isOpen: boolean, close: () => void): void {
  const latest = useRef({ isOpen, close });
  useLayoutEffect(() => {
    latest.current = { isOpen, close };
  });
  useEffect(() => {
    if (!isOpen) return;
    const layer: Layer = { close: () => latest.current.close() };
    layers.push(layer);
    history.pushState(null, "");
    // Sumar otra vez el mismo oyente no hace nada, y sin nada abierto no hace nada él.
    addEventListener("popstate", goBack);
    return () => {
      const place = layers.indexOf(layer);
      if (place >= 0) layers.splice(place, 1);
      // Se cerró con un botón: su entrada del historial se va también. Si lo que se fue es la pantalla entera, no se toca: ya
      // se está en otra página, y un paso atrás la sacaría de ahí.
      if (place >= 0 && !latest.current.isOpen) {
        ownSteps++;
        history.back();
      }
    };
  }, [isOpen]);
}
