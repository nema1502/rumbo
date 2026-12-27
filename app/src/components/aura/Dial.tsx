// El aro: la brújula de Rumbo vista de arriba, la misma que rodea a la isla. Adentro va el QR, o la aguja que busca mientras el
// servidor contesta. Las luces son el avance: una por paso. Entre dos prendidas el aro se pinta, y con todas queda cerrado.
// No usa hooks. El papel mide 390 por 390, que es el ancho de un celular: una unidad es un píxel.
import type { CSSProperties, ReactNode } from "react";
import "./dial.css";

export type DialLight = "off" | "next" | "on";

interface DialProps {
  /** Una luz por paso, desde arriba y hacia la derecha. Sin luces, el aro lleva sus doce marcas. */
  lights?: readonly DialLight[];
  /**
   * "search": la aguja busca, mientras se espera. "renew": la punta da una vuelta cada 20 segundos, que es lo que vive cada código.
   * "rest": la punta quieta, en el rumbo de la marca.
   */
  needle?: "search" | "renew" | "rest";
  /** Con "renew", cuántos segundos le quedan al código de ahora: así la punta llega arriba justo cuando cambia. */
  secondsLeft?: number;
  className?: string;
  /** Lo que va adentro: un cuadrado de 254, que toca el aro con sus cuatro esquinas. */
  children?: ReactNode;
}

const [OUTER, INNER] = [194, 179];
const MIDDLE = (OUTER + INNER) / 2;
const TICKS = 72;
/** Cada cuántos grados va una marca gruesa cuando no hay luces, y cuánto lugar libre deja una luz a cada lado. */
const HOUR = 30, CLEAR = 7;
/** Lo que vive cada código, y lo que tarda la punta en dar la vuelta (WINDOW_SECONDS, en lib/qr-codec.ts). */
export const TURN_SECONDS = 20;

/** Un punto del aro: los grados van desde arriba y hacia la derecha, como en una brújula. */
function at(degrees: number, radius: number): string {
  const turn = (degrees * Math.PI) / 180;
  return `${(Math.sin(turn) * radius).toFixed(1)} ${(-Math.cos(turn) * radius).toFixed(1)}`;
}
const mark = (degrees: number, from: number, to: number): string => `M${at(degrees, from)}L${at(degrees, to)}`;
/** Cuántos grados hay entre dos rumbos, por el lado corto. */
const apart = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

function Ticks({ steps }: { steps: readonly number[] }) {
  const all = Array.from({ length: TICKS }, (_, i) => (i * 360) / TICKS);
  const small = all.filter((degrees) => (steps.length > 0 ? steps.every((step) => apart(degrees, step) > CLEAR) : degrees % HOUR !== 0));
  return (
    <>
      <path className="dial-ticks" d={small.map((degrees) => mark(degrees, 184, 189)).join("")} />
      {steps.length === 0 && <path className="dial-hours" d={all.filter((degrees) => degrees % HOUR === 0).map((degrees) => mark(degrees, 182, 191)).join("")} />}
    </>
  );
}

function Lights({ lights, steps }: { lights: readonly DialLight[]; steps: readonly number[] }) {
  const isClosed = lights.every((light) => light === "on");
  return (
    <>
      {steps.map((step, i) => {
        // El tramo que va de esta luz a la que sigue. El último cierra la vuelta, y se pinta recién con todas prendidas.
        const next = (i + 1) % steps.length;
        const isPainted = next === 0 ? isClosed : lights[i] === "on" && lights[next] === "on";
        return <path key={step} className="dial-arc" data-on={isPainted || undefined} pathLength={1} d={`M${at(step, MIDDLE)}A${MIDDLE} ${MIDDLE} 0 0 1 ${at(step + 360 / steps.length, MIDDLE)}`} />;
      })}
      {steps.map((step, i) => (
        <g key={step} transform={`translate(${at(step, MIDDLE)})`}>
          <g className="dial-light" data-light-is={lights[i]}>
            <circle className="dial-halo" r="17" />
            <circle className="dial-bulb" r="7.5" />
          </g>
        </g>
      ))}
    </>
  );
}

export function Dial({ lights = [], needle = "rest", secondsLeft, className = "", children }: DialProps) {
  const steps = lights.map((_, i) => (i * 360) / lights.length);
  const start = secondsLeft === undefined ? {} : ({ "--dial-start": `${(secondsLeft - TURN_SECONDS).toFixed(1)}s` } as CSSProperties);
  return (
    <div className={`dial ${className}`} data-needle={needle} data-closed={(lights.length > 0 && lights.every((light) => light === "on")) || undefined} style={start}>
      <svg viewBox="-195 -195 390 390" aria-hidden="true">
        <circle className="dial-ring" r={OUTER} />
        <circle className="dial-face" r={INNER} />
        <g className="dial-turns">
          <Ticks steps={steps} />
        </g>
        <Lights lights={lights} steps={steps} />
        {needle === "search" ? (
          <g className="dial-needle busca">
            <path className="dial-north" d="M0-143 27 0 0-13-27 0Z" />
            <path className="dial-south" d="M0 143-27 0 0 13 27 0Z" />
            <circle className="dial-pin" r="11" />
          </g>
        ) : (
          <path className="dial-tip" d="M0-197 11.5-175 0-180-11.5-175Z" />
        )}
      </svg>
      {children && <div className="dial-inside">{children}</div>}
    </div>
  );
}
