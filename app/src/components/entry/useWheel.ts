"use client";
// Mientras se espera, la brújula es un juguete: gira despacio, se la puede empujar con el dedo, y la persona que camina adentro corre
// a esa velocidad. No apura nada ni hace de cuenta que sí: cuando el servidor contesta, se sigue.
import { useEffect, type RefObject } from "react";
import { isStill } from "@/components/scene/camera.ts";

/** Una vuelta entera, a paso tranquilo. */
const TURN_MS = 24_000;
/** Lo más rápido que gira, por fuerte que se la empuje, y cuánto pierde de su envión en cada cuadro. */
const FASTEST = 40;
const DRAG = 0.03;
/** Cuánto más rápido puede caminar la persona. */
const RUN = 3.2;

/** El rumbo de un toque visto desde el centro de la brújula, en vueltas. */
function bearingOf({ clientX, clientY }: PointerEvent, face: DOMRect): number {
  return Math.atan2(clientY - face.y - face.height / 2, clientX - face.x - face.width / 2) / (2 * Math.PI);
}

/** `dial`: lo que envuelve a la brújula (<Dial>), con la persona adentro. */
export function useWheel(dial: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const box = dial.current;
    const ring = box?.querySelector(".dial-turns");
    if (!box || !ring || isStill()) return;

    const turning = ring.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: TURN_MS, iterations: Infinity });
    // Empieza muchas vueltas adelante: así también se la puede empujar para atrás.
    turning.currentTime = TURN_MS * 999;
    const steps = box.querySelector(".person")?.getAnimations({ subtree: true }) ?? [];
    const pace = (rate: number) => steps.forEach((step) => (step.playbackRate = Math.min(RUN, Math.max(1, Math.abs(rate) / 6))));

    let coasting = 0;
    /** La suelta con el envión que traía, y de a poco vuelve a su paso. */
    const coast = (push: number) => {
      let rate = Math.max(-FASTEST, Math.min(FASTEST, push));
      const slowDown = () => {
        rate += (1 - rate) * DRAG;
        if (Math.abs(rate - 1) < 0.05) rate = 1;
        turning.playbackRate = rate;
        pace(rate);
        if (rate !== 1) coasting = requestAnimationFrame(slowDown);
      };
      slowDown();
    };

    const grab = (event: PointerEvent) => {
      cancelAnimationFrame(coasting);
      turning.pause();
      box.setPointerCapture(event.pointerId);
      const face = box.getBoundingClientRect();
      const hold = new AbortController();
      let [last, when, push] = [bearingOf(event, face), event.timeStamp, 0];
      box.addEventListener("pointermove", (move) => {
        const at = bearingOf(move, face);
        // Por el lado corto: al cruzar el punto donde la cuenta empieza de nuevo, no pega la vuelta entera.
        const turned = at - last - Math.round(at - last);
        turning.currentTime = Number(turning.currentTime) + turned * TURN_MS;
        push = 0.6 * push + (0.4 * turned * TURN_MS) / Math.max(1, move.timeStamp - when);
        [last, when] = [at, move.timeStamp];
        pace(push);
      }, { signal: hold.signal });
      const release = () => {
        hold.abort();
        turning.play();
        coast(push);
      };
      box.addEventListener("pointerup", release, { signal: hold.signal });
      box.addEventListener("pointercancel", release, { signal: hold.signal });
    };
    box.addEventListener("pointerdown", grab);
    return () => {
      box.removeEventListener("pointerdown", grab);
      cancelAnimationFrame(coasting);
      turning.cancel();
    };
  }, [dial]);
}
