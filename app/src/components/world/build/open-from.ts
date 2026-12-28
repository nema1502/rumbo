"use client";
// El mundo se abre desde donde se tocó, como si uno se metiera en él. Lo hace el navegador (View Transitions): donde no está,
// o si se pidió menos movimiento, la pantalla cambia y listo.
import { flushSync } from "react-dom";

/** Lo que se tocó y en qué punto. */
interface Tap {
  clientX: number;
  clientY: number;
  /** Cero si fue con el teclado: ahí no hay un punto, y se abre desde el medio de lo elegido. */
  detail: number;
  currentTarget: Element;
}

function centerOf(element: Element): [number, number] {
  const { x, y, width, height } = element.getBoundingClientRect();
  return [x + width / 2, y + height / 2];
}

export function openFrom({ clientX, clientY, detail, currentTarget }: Tap, update: () => void): void {
  if (!("startViewTransition" in document) || matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  const [x, y] = detail === 0 ? centerOf(currentTarget) : [clientX, clientY];
  const root = document.documentElement;
  root.style.setProperty("--opens-at", `${x}px ${y}px`);
  root.dataset.opening = "";
  const { ready, finished } = document.startViewTransition(() => flushSync(update));
  // Si se toca otra cosa antes de que termine, el navegador la corta y lo avisa como un error: no pasó nada malo.
  ready.catch(() => {});
  void finished.finally(() => delete root.dataset.opening);
}
