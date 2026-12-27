// La cámara: cómo se pasa de una pantalla a otra, o de una luz a otra. El mundo queda y uno se acerca o se aleja. Es del
// navegador (View Transitions): donde no está, o si se pidió menos movimiento, la pantalla cambia y listo. Los estilos, en motion.css.
//
// No mueve cajas de a una ni les cambia el ancho: agranda dos fotos. Eso lo hace la placa de video, y el procesador queda libre
// para armar la pantalla que llega.
import { flushSync } from "react-dom";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const isStill = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Lo que dura el viaje va anotado en <html>, y se borra al terminar. */
async function run(kind: "acerca" | "aleja" | "ola" | "salto" | "llega", vars: Record<string, string>, change: () => void | Promise<void>, after?: () => Record<string, string>): Promise<void> {
  const root = document.documentElement;
  if (!("startViewTransition" in document) || isStill()) return change();
  const set = (values: Record<string, string>) => Object.entries(values).forEach(([name, value]) => root.style.setProperty(name, value));
  set(vars);
  root.dataset.viaja = kind;
  const trip = document.startViewTransition(async () => {
    await change();
    if (after) set(after());
  });
  await trip.finished.catch(() => {});
  delete root.dataset.viaja;
}

/**
 * Se mete en `from`, que está en la pantalla de ahora, y sale en `to`, que es lo mismo visto en la que viene. Para volver se dan al
 * revés. Si falta alguno de los dos, lo viejo se va y lo nuevo llega. Para cruzar algo (la puerta) la cámara arranca despacio, con
 * --c-cruza: así se alcanza a ver lo que hay del otro lado.
 */
export function travel(change: () => void | Promise<void>, from?: Box | null, to?: () => Box | null | undefined, curve = "var(--c-viaja)"): Promise<void> {
  if (!from || !to) return run("llega", {}, change);
  return run("acerca", { "--c-camara": curve }, change, () => {
    const there = to() ?? from;
    const scale = there.width / from.width;
    if (scale < 1) document.documentElement.dataset.viaja = "aleja";
    return {
      "--sale-s": `${scale}`, "--sale-x": `${there.x - scale * from.x}px`, "--sale-y": `${there.y - scale * from.y}px`,
      "--entra-s": `${1 / scale}`, "--entra-x": `${from.x - there.x / scale}px`, "--entra-y": `${from.y - there.y / scale}px`,
    };
  });
}

/** Un círculo que sale del medio de `from` y llega hasta la esquina más lejana. */
function ripple(from: Element): Record<string, string> {
  const { x, y, width, height } = from.getBoundingClientRect();
  const [cx, cy] = [x + width / 2, y + height / 2];
  const reach = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy));
  return { "--ola-x": `${cx}px`, "--ola-y": `${cy}px`, "--ola-r": `${reach}px` };
}

/** La ola: cambia la luz de toda la pantalla, desde `from` hacia afuera. Así amanece: del centro de la brújula. */
export const wave = (change: () => void, from: Element): Promise<void> => run("ola", ripple(from), () => flushSync(change));

/** Lo mismo, y además la persona salta de donde estaba a su lugar nuevo (.me, en motion.css). */
export const jump = (change: () => void, from: Element | null): Promise<void> => run("salto", from ? ripple(from) : {}, () => flushSync(change));

/**
 * Cuando la página estuvo `ms` seguidos a la vista, pasa `done`. Si se la tapa en el medio, al volver se cuenta de nuevo: lo que pasa
 * una sola vez no se gasta en una pestaña que nadie mira. Devuelve cómo dejar de esperar.
 */
export function whenWatched(ms: number, done: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", count);
  };
  const count = () => {
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(() => (stop(), done()), ms);
  };
  document.addEventListener("visibilitychange", count);
  count();
  return stop;
}

/** Un golpecito en la mano, donde el celular lo permite. El iPhone no vibra desde la web. */
export const tick = (pattern: number | number[] = 8): void => void navigator.vibrate?.(pattern);
