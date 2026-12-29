// De la lista a la página de un evento sin cortar: la cámara (scene/camera.ts) se mete en la isla que se tocó y sale en la misma
// isla, en grande. Acá se busca dónde está cada una y se espera a que la página nueva esté puesta.
import { isStill, tick, travel, type Box } from "../scene/camera.ts";

/** Lo que mide la plaza del centro en el papel de la isla (world/flat): ahí se mete la cámara, porque está en todas. */
const PLAZA = { rx: 56, ry: 37 };

/** Dónde quedó en la pantalla la plaza de la primera isla dibujada adentro de `holder`. Null si no hay ninguna. */
export function plazaIn(holder: ParentNode | null): Box | null {
  const matrix = holder?.querySelector<SVGSVGElement>(".flat:not(.flat-sky)")?.getScreenCTM();
  if (!matrix || matrix.a === 0) return null;
  const { a: scaleX, d: scaleY, e: x, f: y } = matrix;
  return { x: x - PLAZA.rx * scaleX, y: y - PLAZA.ry * scaleY, width: 2 * PLAZA.rx * scaleX, height: 2 * PLAZA.ry * scaleY };
}

/**
 * Mientras viaja, el navegador deja quieta la pantalla de antes. La página ya viene cargada (el enlace pide prefetch), así que
 * esto casi no se usa: si en este rato no llegó, aparece cuando llegue, sin viaje.
 */
const LIMIT_MS = 600;

let arrived: (() => void) | null = null;

/** Lo llama <Arrival> cuando la página nueva ya está puesta. */
export function arrive(): void {
  arrived?.();
  arrived = null;
}

/** Va a la página que abre `push`, viajando desde la isla de `card`. Devuelve false si acá no se puede: que abra como siempre. */
export function travelToPage(card: Element, push: () => void): boolean {
  const from = plazaIn(card);
  if (!from || isStill() || !("startViewTransition" in document)) return false;
  let isThere = false;
  const change = () =>
    new Promise<void>((done) => {
      arrived = () => {
        isThere = true;
        done();
      };
      setTimeout(done, LIMIT_MS);
      push();
    });
  // Al moverse las dos fotos queda un borde libre: ahí sigue el cielo de la isla que se tocó (album.css), y no la lista agrandada.
  const { style, dataset } = document.documentElement;
  const sky = card.querySelector(".hour-sky rect")?.getAttribute("fill");
  if (sky) {
    style.setProperty("--travel-sky", sky);
    dataset.travelSky = "";
  }
  const forgetSky = () => {
    style.removeProperty("--travel-sky");
    delete dataset.travelSky;
  };
  const to = () => {
    if (isThere) return plazaIn(document.querySelector("main"));
    // Sigue puesta la lista: no tiene por qué apagarse.
    forgetSky();
    return null;
  };
  tick();
  void travel(change, from, to).finally(forgetSky);
  return true;
}
