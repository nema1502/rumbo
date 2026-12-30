// Lo que anima la hoja de estilos en la medianoche lleva su propio reloj, y el día repetido se pausa y vuelve atrás. Esto lo mantiene en el
// segundo de la isla: si la isla se para, se para, y si salta, salta con ella. En vivo no tiene nada que corregir.
import { useEffect, useRef, useState, type RefObject } from "react";

const LOOK_EVERY = 200;
/** Con menos que esto de diferencia no se toca: el arreglo se notaría más que el error. */
const NOTICEABLE = 120;

interface InStep<E extends HTMLElement> {
  /** Lo animado, o lo que lo envuelve. */
  element: RefObject<E | null>;
  /** En qué segundo apareció: su animación arranca desde ahí. */
  start: number;
}

export function useInStep<E extends HTMLElement>(since: () => number): InStep<E> {
  const element = useRef<E>(null);
  const [start] = useState(since);
  useEffect(() => {
    let last = NaN;
    const timer = setInterval(() => {
      const now = since();
      const isStopped = now === last;
      last = now;
      for (const animation of element.current?.getAnimations?.({ subtree: true }) ?? []) {
        if (isStopped) animation.pause();
        else if (animation.playState === "paused") animation.play();
        const passed = (now - start) * 1000;
        if (Math.abs(Number(animation.currentTime) - passed) > NOTICEABLE) animation.currentTime = passed;
      }
    }, LOOK_EVERY);
    return () => clearInterval(timer);
  }, [since, start]);
  return { element, start };
}
