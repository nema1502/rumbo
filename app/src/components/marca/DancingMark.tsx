"use client";
// La marca en movimiento: baila como un trompo mientras algo se está anotando y se planta cuando quedó. No trae ninguna
// librería: en cada cuadro vuelve a calcular el mismo dibujo (aro.ts) con la aguja caída para otro lado (spin.ts). Quien pidió
// menos movimiento la ve quieta y entera. Es un adorno: qué se está esperando lo dice el texto de al lado (Waiting.tsx).
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { ARO, draw, tilted, type Drawing } from "./aro.ts";
import { LogoRumbo } from "./LogoRumbo.tsx";
import { advance, arriving, hasLanded, landingFor, resting, type Spin } from "./spin.ts";
import "./marca.css";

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
  const motion = useRef<Spin | null>(null);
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

    const now = (motion.current ??= dancing ? resting() : arriving());
    const landing = dancing ? null : landingFor(now);
    let last = performance.now();
    let frame = 0;
    const step = (time: number) => {
      // De a pasos cortos, para que en un celular lento dure lo mismo. Al volver de otra pestaña sigue desde donde estaba.
      for (let left = Math.min(time - last, 250); left > 0; left -= 16) advance(now, Math.min(left, 16) / 1000, landing);
      last = time;
      if (landing !== null && hasLanded(now, landing)) {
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
