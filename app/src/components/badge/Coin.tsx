"use client";
// La medalla en la mano: tiene canto, se inclina con el dedo o con el celular, y se da vuelta. Con un envión del dedo gira entera, como
// cualquier moneda. Se mueve con los mismos resortes que la credencial (pass/glow). Quieta no gasta nada.
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { isStill } from "@/components/scene/camera.ts";
import { followLean } from "../pass/glow/lean.ts";
import { Spring } from "../pass/glow/spring.ts";
import "./badge.css";
import { MedalEdge } from "./Medal.tsx";

/** Cuánto se inclina, en grados, con el dedo en el borde. */
const MOST_LEAN = 24;
/** Las capas del canto, de adelante hacia atrás. */
const EDGE = [3, 2, 1, 0, -1, -2, -3];

/** Un envión: tantos píxeles de costado, en menos de este tiempo. */
const FLICK = { far: 36, ms: 320 };

interface CoinProps {
  /** Lo que se ve de frente (DeepMedal). */
  front: ReactNode;
  /** El revés. De frente, nada de lo que tiene se puede tocar. */
  back?: ReactNode;
  isFlipped?: boolean;
  /** Llega girando: quien abre la página ve que es una moneda antes de tocarla. */
  spins?: boolean;
  label: string;
  /** Lo que se mide para hacerla viajar. */
  ref?: RefObject<HTMLDivElement | null>;
}

export function Coin({ ref, front, back, isFlipped = false, spins = false, label }: CoinProps) {
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const flip = useRef<(over: boolean) => void>(() => undefined);

  useEffect(() => {
    const [holder, coin] = [root.current!, body.current!];
    const [x, y, turn] = [new Spring(0, 130, 0.5), new Spring(0, 130, 0.5), new Spring(0, 90, 0.34)];
    /** Las vueltas enteras, aparte: van con más calma, y caen siempre de la misma cara. */
    const roll = new Spring(0, 26, 0.3);
    const stop = new AbortController();
    /** La cara que muestra al quedarse quieta: 0 de frente, 1 del revés. */
    let side = 0;
    let ticking = 0;
    let last = 0;
    const draw = () => {
      coin.style.transform = `rotateX(${(-y.value * MOST_LEAN).toFixed(2)}deg) rotateY(${(x.value * MOST_LEAN + turn.value * 180 + roll.value * 360).toFixed(2)}deg)`;
      holder.style.setProperty("--lean", (x.value + y.value * 0.5).toFixed(3));
    };
    const frame = (now: number) => {
      const seconds = last > 0 ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const isMoving = [x, y, turn, roll].map((spring) => spring.step(seconds)).includes(true);
      draw();
      ticking = isMoving ? requestAnimationFrame(frame) : 0;
      if (!isMoving) last = 0;
    };
    const wake = () => (ticking ||= requestAnimationFrame(frame));
    const spin = (way: number) => {
      roll.value -= way;
      wake();
    };
    flip.current = (over) => {
      const to = Number(over);
      if (side === to) return;
      side = turn.target = to;
      [x.target, y.target] = [0, 0];
      if (!isStill()) return void wake();
      turn.value = to;
      draw();
    };
    followLean(coin, (lean) => {
      // Del revés se escribe: ahí no se mueve.
      if (isStill() || side === 1) return;
      [x.target, y.target] = lean;
      wake();
    }, stop.signal);
    let held: { x: number; at: number } | null = null;
    const { signal } = stop;
    coin.addEventListener("pointerdown", ({ clientX, timeStamp }) => (held = { x: clientX, at: timeStamp }), { signal });
    coin.addEventListener("pointercancel", () => (held = null), { signal });
    // Se suelta en cualquier lado: con el envión, el dedo ya salió de la medalla
    window.addEventListener("pointerup", ({ clientX, timeStamp }) => {
      const far = held ? clientX - held.x : 0;
      if (held && side === 0 && !isStill() && Math.abs(far) > FLICK.far && timeStamp - held.at < FLICK.ms) spin(Math.sign(far));
      held = null;
    }, { signal });
    if (spins && !isStill()) spin(1);
    return () => {
      stop.abort();
      cancelAnimationFrame(ticking);
    };
  }, [spins]);
  useEffect(() => flip.current(isFlipped), [isFlipped]);

  return (
    <div ref={ref} className="coin">
      <div ref={root} className="coin-hold">
        <div ref={body} className="coin-body">
          {EDGE.map((depth) => (
            <div key={depth} className="coin-edge" style={{ transform: `translateZ(calc(${depth} * var(--thick)))` }}>
              <MedalEdge />
            </div>
          ))}
          <div className="coin-front" role="img" aria-label={label} aria-hidden={isFlipped || undefined}>
            {front}
          </div>
          {back && (
            <div className="coin-back" inert={!isFlipped}>
              {back}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
