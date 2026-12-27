"use client";
// El mundo se abre desde donde se tocó, como si uno se metiera en él. Es del navegador (View Transitions): donde no está, o
// si se pidió menos movimiento, la pantalla cambia y listo.
import { flushSync } from "react-dom";

/** El punto que se tocó. Con el teclado no hay ninguno: es el medio de lo que se eligió. */
interface Tap {
  clientX: number;
  clientY: number;
  detail: number;
  currentTarget: Element;
}

export function openFrom({ clientX, clientY, detail, currentTarget }: Tap, update: () => void): void {
  if (!("startViewTransition" in document) || matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  const box = currentTarget.getBoundingClientRect();
  const [x, y] = detail === 0 ? [box.x + box.width / 2, box.y + box.height / 2] : [clientX, clientY];
  const root = document.documentElement;
  root.style.setProperty("--opens-at", `${x}px ${y}px`);
  root.dataset.opening = "";
  const transition = document.startViewTransition(() => flushSync(update));
  void transition.finished.finally(() => delete root.dataset.opening);
}
