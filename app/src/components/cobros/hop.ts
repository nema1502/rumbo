// El salto: lo que se tocó en el estante cae en la bolsa. Se mueve una copia, y se borra al llegar: la cuenta ya cambió con el toque,
// así que quien atiende puede tocar lo que sigue sin esperar a nadie.
import { isStill } from "@/components/scene/camera.ts";

const FLIGHT_MS = 430;
/** Cuánto sube antes de caer, en píxeles. */
const RISES = 56;

export function hop(from: Element | null | undefined, to: Element | null | undefined): void {
  if (!from || !to || isStill()) return;
  const [start, end] = [from.getBoundingClientRect(), to.getBoundingClientRect()];
  const flying = from.cloneNode(true) as HTMLElement;
  flying.classList.add("hopping");
  Object.assign(flying.style, { left: `${start.left}px`, top: `${start.top}px`, width: `${start.width}px`, height: `${start.height}px` });
  // Cae en la boca de la bolsa, más cerca de donde estaba que del medio.
  const x = Math.min(Math.max(start.left + start.width / 2, end.left + end.width * 0.2), end.right - end.width * 0.2) - (start.left + start.width / 2);
  const y = end.top + end.height * 0.3 - (start.top + start.height / 2);
  // Al lado de los estantes, que es de donde toma sus colores.
  from.closest(".flat")?.append(flying);
  flying.animate(
    [
      { transform: "none", easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
      { transform: `translate(${x * 0.45}px, ${Math.min(0, y) - RISES}px) rotate(${x < 0 ? -14 : 14}deg) scale(1.12)`, easing: "cubic-bezier(0.6, 0, 0.9, 0.6)", offset: 0.42 },
      { transform: `translate(${x}px, ${y}px) rotate(${x < 0 ? -26 : 26}deg) scale(0.62)` },
    ],
    { duration: FLIGHT_MS },
  ).finished.finally(() => flying.remove());
  to.animate([{ transform: "none" }, { transform: "scale(1.03, 0.94)" }, { transform: "scale(0.99, 1.02)" }, { transform: "none" }], { duration: 260, delay: FLIGHT_MS - 60 });
}
