// Dónde está parada la persona, para que la cámara se meta en ella al abrir el ropero y vuelva a ella al cerrarlo. La figura de siempre y la
// grande se dibujan en el mismo papel (PAPER, en scene/person/Figure.tsx): por eso una queda justo encima de la otra.
import type { Box } from "@/components/scene/camera.ts";

export const personIn = (place: Element): Element | null => place.querySelector("svg.person, svg.hero");
export const heroIn = (page: ParentNode): Element | null => page.querySelector(".wardrobe-who svg.hero");

/** Null si no está o quedó fuera de la pantalla: ahí no hay viaje, y la pantalla cambia sola. */
export function boxOf(drawing: Element | null): Box | null {
  const box = drawing?.getBoundingClientRect();
  if (!box || box.width === 0 || box.bottom < 0 || box.top > innerHeight) return null;
  return { x: box.x, y: box.y, width: box.width, height: box.height };
}
