"use client";
// El botón de la escena cambia con cada paso, y mientras la persona cruza el puente no está. Quien venía con el teclado no pierde su
// lugar: el foco espera en la escena y pasa al botón nuevo apenas aparece.
import { useEffect, useRef, type RefObject } from "react";

/** `action`: cuál es el botón de ahora, o null si no hay ninguno. */
export function useActionFocus(scene: RefObject<HTMLElement | null>, action: string | null): void {
  /** El foco es del botón: está en él, o espera en la escena a que venga el que sigue. */
  const isHeld = useRef(false);
  useEffect(() => {
    const note = ({ target }: FocusEvent) => {
      const isWaiting = target === scene.current && isHeld.current;
      isHeld.current = isWaiting || (target instanceof Element && scene.current?.contains(target) === true && target.closest(".scene-action") !== null);
    };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, [scene]);

  useEffect(() => {
    const here = document.activeElement;
    // Si el botón sigue siendo el mismo elemento, o la persona ya se fue a otra parte de la página, no se toca nada.
    if (!isHeld.current || (here !== document.body && here !== scene.current)) return;
    const next = action && scene.current?.querySelector<HTMLElement>(".scene-action :is(a, button)");
    (next || scene.current)?.focus({ preventScroll: true });
  }, [scene, action]);
}
