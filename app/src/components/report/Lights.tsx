// Una luz por cada persona que se inscribió: prendida si vino, apagada si no. Es lo primero que ve quien auspicia, y se puede contar.
// Cada fila es un solo trazo, así mil luces pesan lo mismo que diez. Sin hooks: se prende solo con estilos (report.css).
import type { CSSProperties } from "react";
import { lightGrid } from "./report-view.ts";

/** El lugar de las luces, en píxeles de un celular de 390. En una pantalla más ancha crecen enteras. */
export const ROOM = { width: 350, height: 196, most: 39 };
/** El radio de cada luz, en lo que va de una a otra. */
const RADIUS = 0.33;

interface Point {
  x: number;
  y: number;
}
const at = ({ x, y }: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;
/** Un punto redondo: una línea que casi no mide nada, con las puntas redondas. */
const dots = (points: readonly Point[]) => points.map((point) => `M${at(point)}h.01`).join("");
const rings = (points: readonly Point[], radius: number) =>
  points.map(({ x, y }) => `M${at({ x: x - radius, y })}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0`).join("");

export function Lights({ signedUp, cameIn }: { signedUp: number; cameIn: number }) {
  const grid = lightGrid(signedUp, cameIn, ROOM);
  if (!grid) return null;
  const { columns, rows, pitch, total, lit } = grid;
  const spots = Array.from({ length: total }, (_, i) => ({ x: ((i % columns) + 0.5) * pitch, y: (Math.floor(i / columns) + 0.5) * pitch }));
  const [on, off] = [spots.slice(0, lit), spots.slice(lit)];
  return (
    <svg className="lights" viewBox={`0 0 ${ROOM.width} ${(rows * pitch).toFixed(1)}`} style={{ "--pitch": pitch } as CSSProperties} aria-hidden="true">
      <path className="lights-glow" d={dots(on)} />
      <path className="lights-glow" data-near="" d={dots(on)} />
      {Array.from({ length: Math.ceil(lit / columns) }, (_, row) => (
        <g key={row} className="lights-row" style={{ "--row": row } as CSSProperties}>
          <path className="lights-bulb" d={dots(on.slice(row * columns, (row + 1) * columns))} />
          <path className="lights-core" d={dots(on.slice(row * columns, (row + 1) * columns))} />
        </g>
      ))}
      <path className="lights-off" d={rings(off, Number((pitch * RADIUS).toFixed(1)))} />
    </svg>
  );
}
