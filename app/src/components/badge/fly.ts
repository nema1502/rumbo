// La medalla viaja: del sello a su ventana, y de la ventana a la billetera. Queda donde la puso la hoja de estilos, y sale desde donde se la
// vio por última vez.
import { isStill } from "@/components/scene/camera.ts";

interface Flight {
  duration?: number;
  /** Cuánto sube por encima de donde va a caer, en píxeles, si hay lugar: el título no lo tapa. */
  lift?: number;
}

/** Lo que ocupa el título, arriba. */
const TITLE = 84;

export function flyFrom(piece: HTMLElement | null, from: DOMRect | null, { duration = 560, lift = 0 }: Flight = {}): void {
  if (!piece || !from || isStill()) return;
  const to = piece.getBoundingClientRect();
  const scale = from.width / to.width;
  const [x, y] = [from.x + from.width / 2 - (to.x + to.width / 2), from.y + from.height / 2 - (to.y + to.height / 2)];
  const start = { transform: `translate(${x}px, ${y}px) scale(${scale})` };
  // Primero sube y se achica; después cae derecho adentro.
  const frames = lift
    ? [{ ...start, easing: "cubic-bezier(0.3, 0.6, 0.3, 1)" }, { transform: `translateY(${-Math.min(lift, Math.max(40, to.y - TITLE))}px) scale(1.12)`, offset: 0.6, easing: "cubic-bezier(0.6, 0, 0.9, 0.6)" }, { transform: "none" }]
    : [{ ...start, easing: "cubic-bezier(0.32, 0.72, 0, 1)" }, { transform: "none" }];
  piece.animate(frames, { duration, fill: "backwards" });
}
