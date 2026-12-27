"use client";
// La marca en movimiento: baila como un trompo mientras algo se está anotando y se planta cuando quedó. No trae ninguna
// librería: en cada cuadro vuelve a calcular el mismo dibujo (aro.ts) con la aguja caída para otro lado. Quien pidió menos
// movimiento la ve quieta y entera. Es un adorno: qué se está esperando lo dice el texto de al lado (Waiting.tsx).
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { ARO, REST, draw, tilted, type Drawing } from "./aro.ts";
import { LogoRumbo } from "./LogoRumbo.tsx";
import "./marca.css";

/** A cuántos grados por segundo baila: una vuelta y cuarto. */
const CRUISE = 450;
/** Cuántos grados más y menos se inclina mientras baila, y cada cuántos segundos va y viene. */
const LEAN = 6;
const LEAN_EVERY = 2.3;
/** El resorte con el que se planta: se pasa apenas, vuelve y se queda quieta, como la aguja de una brújula. */
const PULL = 42;
const DRAG = 9.4;

const LOGO = draw(ARO);
const neverChanges = () => () => {};

interface Props {
  /** Algo se está anotando. Cuando deja de ser así, se planta. */
  dancing: boolean;
  /** En píxeles, de 40 para arriba. Al girar, la aguja se sale un cuarto por arriba y por abajo. */
  size?: number;
}

export function DancingMark({ dancing, size = 56 }: Props) {
  const mark = useRef<SVGSVGElement>(null);
  const motion = useRef<{ tilt: number; turn: number; speed: number; sway: number } | null>(null);
  // Si aparece quieta es porque lo que se esperaba ya quedó: se planta al llegar. Pero si la página vino dibujada del servidor
  // (alguien la recarga, o abre el enlace otro día), ya estaba plantada: moverla sería un salto.
  const fromServer = useRef(useSyncExternalStore(neverChanges, () => false, () => true));

  useLayoutEffect(() => {
    const [ink, tip] = mark.current?.querySelectorAll("path") ?? [];
    if (!ink || !tip) return;
    const paint = (drawing: Drawing) => {
      ink.setAttribute("d", drawing.ink);
      tip.setAttribute("d", drawing.tip);
    };
    const stay = !dancing && !motion.current && fromServer.current;
    if (stay || matchMedia("(prefers-reduced-motion: reduce)").matches) return paint(LOGO);

    const now = (motion.current ??= dancing ? { ...REST, speed: 0, sway: 0 } : { tilt: REST.tilt + LEAN, turn: REST.turn - 400, speed: CRUISE, sway: 0 });
    // Se planta en la próxima vuelta que le deje lugar para frenar.
    const landing = REST.turn + 360 * Math.ceil((now.turn + 120 - REST.turn) / 360);
    let last = performance.now();
    let frame = 0;
    const move = (seconds: number) => {
      const ease = 1 - Math.exp(-5 * seconds);
      now.sway += seconds;
      now.speed += dancing ? (CRUISE - now.speed) * ease : (PULL * (landing - now.turn) - DRAG * now.speed) * seconds;
      now.turn += now.speed * seconds;
      now.tilt += (REST.tilt + (dancing ? LEAN * Math.sin((now.sway * 2 * Math.PI) / LEAN_EVERY) : 0) - now.tilt) * ease;
    };
    const step = (time: number) => {
      // De a pasos cortos, para que en un celular lento dure lo mismo. Al volver de otra pestaña sigue desde donde estaba.
      for (let left = Math.min(time - last, 250); left > 0; left -= 16) move(Math.min(left, 16) / 1000);
      last = time;
      if (!dancing && Math.abs(landing - now.turn) < 0.3 && Math.abs(now.speed) < 3) {
        motion.current = null;
        return paint(LOGO);
      }
      paint(draw(tilted(now.tilt, now.turn), 4));
      frame = requestAnimationFrame(step);
    };
    step(last);
    return () => cancelAnimationFrame(frame);
  }, [dancing]);

  return <LogoRumbo ref={mark} size={size} className="marca-viva" />;
}
