// Las manos de quien mira: el dedo, el ratón, la rueda y el teclado. Acá se traducen a "girar", "acercar" y "tocar".
//
// La isla nunca se queda con la página: el dedo que va de costado la gira, y el que va para arriba o para abajo sigue
// deslizando la página (touch-action en world.css). Inclinarla es del ratón y de las flechas. La rueda acerca solo si la
// página no tiene a dónde ir, o con Ctrl. Las flechas la mueven cuando tiene el foco, y con Tab se sigue de largo.

export interface Gestures {
  /** Cuánto girar y cuánto subir, en radianes. */
  drag(turn: number, tilt: number): void;
  /** Menos de 1 acerca. */
  zoom(factor: number): void;
  /** Un toque, en píxeles de la pantalla. */
  tap(x: number, y: number): void;
  /** El ratón pasa por arriba, sin apretar. */
  hover(x: number, y: number): void;
}

/** Hasta estos píxeles, es un toque y no un arrastre. */
const TAP_SLOP = 7;
const TURN_PER_PIXEL = 0.0062;
const TILT_PER_PIXEL = 0.0042;
const TURN_KEYS: Record<string, readonly [turn: number, tilt: number]> = {
  ArrowLeft: [-0.22, 0],
  ArrowRight: [0.22, 0],
  ArrowUp: [0, 0.12],
  ArrowDown: [0, -0.12],
};
const ZOOM_KEYS: Record<string, number> = { "+": 0.86, "=": 0.86, "-": 1.16 };

interface Finger {
  x: number;
  y: number;
}

/** Empieza a escuchar. Devuelve cómo dejar de hacerlo. */
export function listenToHands(canvas: HTMLCanvasElement, gestures: Gestures): () => void {
  const ears = new AbortController();
  const { signal } = ears;
  const fingers = new Map<number, Finger>();
  /** Cuánto se movió desde que apoyó, y a cuánto estaban los dos dedos en el paso anterior. */
  let travelled = 0;
  let pinch = 0;

  const press = (event: PointerEvent): void => {
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // Con dos dedos ya no es un toque.
    travelled = fingers.size === 1 ? 0 : Infinity;
    pinch = 0;
    canvas.setPointerCapture(event.pointerId);
  };

  const move = (event: PointerEvent): void => {
    const finger = fingers.get(event.pointerId);
    if (!finger) {
      if (event.pointerType === "mouse") gestures.hover(event.clientX, event.clientY);
      return;
    }
    const dx = event.clientX - finger.x;
    const dy = event.clientY - finger.y;
    travelled += Math.hypot(dx, dy);
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 2) pinchStep();
    else if (travelled > TAP_SLOP) gestures.drag(-dx * TURN_PER_PIXEL, event.pointerType === "touch" ? 0 : dy * TILT_PER_PIXEL);
  };

  const pinchStep = (): void => {
    const [a, b] = [...fingers.values()];
    if (!a || !b) return;
    const apart = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch > 0 && apart > 0) gestures.zoom(pinch / apart);
    pinch = apart;
  };

  const release = (event: PointerEvent): void => {
    if (!fingers.delete(event.pointerId)) return;
    pinch = 0;
    if (event.type === "pointerup" && travelled < TAP_SLOP) gestures.tap(event.clientX, event.clientY);
  };

  const wheel = (event: WheelEvent): void => {
    if (!event.ctrlKey && pageScrolls()) return;
    event.preventDefault();
    gestures.zoom(Math.exp(Math.sign(event.deltaY) * Math.min(0.16, Math.abs(event.deltaY) * 0.0014)));
  };

  const key = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const turn = TURN_KEYS[event.key];
    const zoom = ZOOM_KEYS[event.key];
    if (turn) gestures.drag(...turn);
    if (zoom) gestures.zoom(zoom);
    if (turn || zoom) event.preventDefault();
  };

  canvas.addEventListener("pointerdown", press, { signal });
  canvas.addEventListener("pointermove", move, { signal });
  canvas.addEventListener("pointerup", release, { signal });
  canvas.addEventListener("pointercancel", release, { signal });
  canvas.addEventListener("wheel", wheel, { signal, passive: false });
  canvas.addEventListener("keydown", key, { signal });
  return () => ears.abort();
}

function pageScrolls(): boolean {
  const { scrollHeight, clientHeight } = document.documentElement;
  return scrollHeight > clientHeight + 1;
}
