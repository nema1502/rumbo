// Dónde está parada la persona, para que la cámara se meta en ella al abrir el ropero y vuelva a ella al cerrarlo. La figura de siempre y la
// grande se dibujan en el mismo papel (PAPER, en scene/person/Figure.tsx): por eso una queda justo encima de la otra.
import type { Box } from "@/components/scene/camera.ts";
import { PAPER } from "@/components/scene/person/Figure.tsx";

export const personIn = (place: Element): Element | null => place.querySelector("svg.person, svg.hero");
export const heroIn = (page: ParentNode): Element | null => page.querySelector(".wardrobe .hero-who svg.hero");

/**
 * Lo que mide el papel adentro de su lugar, que puede ser más ancho o más alto: va centrado, y pisa abajo. Null si no está o quedó fuera de
 * la pantalla: ahí no hay viaje, y la pantalla cambia sola.
 */
export function boxOf(drawing: Element | null): Box | null {
  const place = drawing?.getBoundingClientRect();
  if (!place || place.width === 0 || place.bottom < 0 || place.top > innerHeight) return null;
  const scale = Math.min(place.width / PAPER.width, place.height / PAPER.height);
  const [width, height] = [PAPER.width * scale, PAPER.height * scale];
  return { x: place.x + (place.width - width) / 2, y: place.bottom - height, width, height };
}
