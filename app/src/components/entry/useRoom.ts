"use client";
// El alto que queda a la vista cuando se abre el teclado: la escena se achica a esa medida, y así la persona y el botón quedan arriba
// de las teclas y no atrás.
import { useEffect, type RefObject } from "react";

export function useRoom(scene: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => scene.current?.style.setProperty("--room", `${Math.round(view.height)}px`);
    fit();
    view.addEventListener("resize", fit);
    return () => view.removeEventListener("resize", fit);
  }, [scene]);
}
