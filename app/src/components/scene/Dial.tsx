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
   * "search": la aguja busca, mientras se espera. "renew": la punta queda arriba, como en la mira de la puerta, y el aro da una vuelta
   * cada 20 segundos, que es lo que vive cada código. "rest": la punta quieta, en el rumbo de la marca. "seek": con un QR que espera a que
   * lo lean, la punta busca a esa persona, y con "aim" ya la encontró.
   */
  needle?: "search" | "renew" | "rest" | "seek" | "aim";
  /** Hay un QR adentro, o lo hubo recién: las luces van corridas hasta donde se ven. */
  hasQr?: boolean;
  /** Con "renew", cuántos segundos le quedan al código de ahora: así la marca gruesa llega a la punta justo cuando cambia. */
  secondsLeft?: number;
  className?: string;
  /** Lo que va adentro: un cuadrado de 254, que toca el aro con sus cuatro esquinas. */
  children?: ReactNode;
}

const [OUTER, INNER] = [194, 179];
const MIDDLE = (OUTER + INNER) / 2;
const TICKS = 72;
/** Lo que vive cada código, y lo que tarda el aro en dar la vuelta (WINDOW_SECONDS, en lib/qr-codec.ts). */
const TURN_SECONDS = 20;

/** Un punto del aro: los grados van desde arriba y hacia la derecha, como en una brújula. */
function at(degrees: number, radius: number): string {
  const turn = (degrees * Math.PI) / 180;
  return `${(Math.sin(turn) * radius).toFixed(1)} ${(-Math.cos(turn) * radius).toFixed(1)}`;
}
const marks = (all: readonly number[], from: number, to: number): string => all.map((degrees) => `M${at(degrees, from)}L${at(degrees, to)}`).join("");

/** A cuántos grados va cada luz: parejas, desde arriba. */
const evenly = (count: number): number[] => Array.from({ length: count }, (_, i) => (i * 360) / count);

/** Dónde se ve una luz con el QR adentro, de arriba hacia abajo por un costado: en el medio la tapa una esquina, y al lado termina la pantalla. */
const IN_SIGHT = [[0, 30], [60, 64], [116, 120], [150, 180]] as const;

/** Con el QR adentro, a medio paso, porque arriba está la punta, y corridas hasta donde se las ve. */
export function aroundQr(count: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const even = ((i + 0.5) * 360) / count;
    const fromTop = Math.min(even, 360 - even);
    const spots = IN_SIGHT.map(([from, to]) => Math.min(to, Math.max(from, fromTop)));
    const seen = spots.reduce((best, spot) => (Math.abs(spot - fromTop) < Math.abs(best - fromTop) ? spot : best));
    return even > 180 ? 360 - seen : seen;
  });
}

/** El tramo del aro que va de un rumbo al otro. Con una sola luz da la vuelta entera, y le falta un pelo: si no, no se dibuja. */
function arc(from: number, to: number): string {
  const sweep = Math.min(359.9, (to - from + 360) % 360 || 360);
  return `M${at(from, MIDDLE)}A${MIDDLE} ${MIDDLE} 0 ${sweep > 180 ? 1 : 0} 1 ${at(from + sweep, MIDDLE)}`;
}

/** Las marcas del aro, con una gruesa cada tantos grados. */
function Ticks({ thickEvery }: { thickEvery: number }) {
  const all = Array.from({ length: TICKS }, (_, i) => (i * 360) / TICKS);
  const isThick = (degrees: number) => degrees % thickEvery === 0;
  return (
    <>
      <path className="dial-ticks" d={marks(all.filter((degrees) => !isThick(degrees)), 184, 189)} />
      <path className="dial-hours" d={marks(all.filter(isThick), 182, 191)} />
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
        const isGoing = lights[i] === "on" && lights[next] === "next";
        return <path key={step} className="dial-arc" data-on={isPainted || undefined} data-going={isGoing || undefined} pathLength={1} d={arc(step, steps[next]!)} />;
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

export function Dial({ lights = [], needle = "rest", hasQr = needle === "renew", secondsLeft, className = "", children }: DialProps) {
  const steps = hasQr ? aroundQr(lights.length) : evenly(lights.length);
  const start = secondsLeft === undefined ? {} : ({ "--dial-start": `${(secondsLeft - TURN_SECONDS).toFixed(1)}s` } as CSSProperties);
  return (
    <div className={`dial ${className}`} data-needle={needle} data-closed={(lights.length > 0 && lights.every((light) => light === "on")) || undefined} style={start}>
      <svg viewBox="-195 -195 390 390" aria-hidden="true">
        <circle className="dial-ring" r={OUTER} />
        <circle className="dial-face" r={INNER} />
        <g className="dial-turns">
          {/* Con luces, una sola gruesa: la que se ve dar la vuelta */}
          <Ticks thickEvery={lights.length > 0 ? 360 : 30} />
        </g>
        <Lights lights={lights} steps={steps} />
        {needle === "search" ? (
          <g className="dial-needle busca">
            <path className="dial-north" d="M0-143 27 0 0-13-27 0Z" />
            <path className="dial-south" d="M0 143-27 0 0 13 27 0Z" />
            <circle className="dial-pin" r="11" />
          </g>
        ) : (
          <path className="dial-tip" d="M0-200 11.5-171 0-177-11.5-171Z" />
        )}
      </svg>
      {children && <div className="dial-inside">{children}</div>}
    </div>
  );
}
