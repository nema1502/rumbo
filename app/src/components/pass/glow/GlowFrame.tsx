// El marco de la credencial del final, quieto: el cielo de su hora en aros, la rosa de oro, la aguja, el aro del color del evento y
// las luces. Es lo primero que se ve, y lo que queda si el celular no puede con la luz de la placa (glow.ts), que pinta lo mismo en
// movimiento. No usa hooks.
import { ACCENTS } from "@/world/flat/palette.ts";
import type { AccentId } from "@/world/types.ts";
import type { Glow } from "../day.ts";
import { CARD, HOOP, NEEDLE } from "./layout.ts";

/** A cuánto del borde de la credencial llega cada aro del cielo, de afuera hacia adentro. */
const REACH = [150, 92, 52, 18] as const;
const GOLD = ["#c2831d", "#f5c451", "#ffe9ae"] as const;
const POINTS = 32;
/** Cada cuánto va una luz. */
const BULB_EVERY = 29;

/** El borde de la credencial, corrido hacia afuera. */
function outline(by: number) {
  const [width, height] = [CARD.width + 2 * by, CARD.height + 2 * by];
  return { x: -width / 2, y: -height / 2, width, height, rx: CARD.round + by };
}

/** A cuánto está el aro en esa dirección: sobre un costado recto o, cerca de la esquina, un poco más adentro. */
function rimAt(turn: number): number {
  const [sin, cos] = [Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn))];
  return Math.min((CARD.width / 2 + 24) / Math.max(sin, 1e-4), (CARD.height / 2 + 24) / Math.max(cos, 1e-4), Math.hypot(CARD.width / 2, CARD.height / 2) + 8);
}

/** Las puntas de la rosa, cada una en dos caras: una que mira a la luz y otra que no. */
function Rose() {
  const half = Math.PI / POINTS;
  const at = (turn: number, far: number) => `${(Math.sin(turn) * far).toFixed(1)} ${(-Math.cos(turn) * far).toFixed(1)}`;
  return Array.from({ length: POINTS }, (_, i) => {
    const turn = (i / POINTS) * 2 * Math.PI;
    const tall = i % 8 === 0 ? 74 : i % 4 === 0 ? 62 : i % 2 === 0 ? 44 : 27;
    const tip = at(turn, rimAt(turn) + tall);
    return [-1, 1].map((side) => {
      const facesLight = Math.cos(turn + (side * Math.PI) / 2 + 0.6) > 0;
      return <path key={`${i} ${side}`} d={`M${tip}L${at(turn + side * half, rimAt(turn + side * half) - 10)}L${at(turn, rimAt(turn) - 10)}Z`} fill={GOLD[facesLight ? 1 : 0]} />;
    });
  });
}

export function GlowFrame({ accent, sky, glow }: { accent: AccentId; sky: readonly string[]; glow: Glow }) {
  const [, picked, toured, voted, both] = glow;
  const shades = ACCENTS[accent];
  const hoop = outline(HOOP);
  const around = 2 * (hoop.width + hoop.height - 4 * hoop.rx) + 2 * Math.PI * hoop.rx;
  const every = around / Math.round(around / BULB_EVERY);
  const bulbs = { ...hoop, fill: "none", strokeLinecap: "round" as const, strokeDasharray: `0 ${every.toFixed(2)}` };
  return (
    <svg className="glow-frame" viewBox={`${-CARD.width / 2} ${-CARD.height / 2} ${CARD.width} ${CARD.height}`} aria-hidden="true">
      {REACH.map((reach, i) => <rect key={reach} {...outline(reach)} fill={sky[i + 1]} />)}
      {both > 0 && <Rose />}
      {voted > 0 && (
        <g transform={`rotate(${NEEDLE.turn})`}>
          <path d={`M0 ${-NEEDLE.length} ${NEEDLE.width} 0H${-NEEDLE.width}Z`} fill="var(--marca-punta)" />
          <path d={`M0 ${NEEDLE.length} ${NEEDLE.width} 0H${-NEEDLE.width}Z`} fill="#1c3252" />
        </g>
      )}
      {picked > 0 && (
        <>
          <rect {...hoop} fill="none" stroke={shades.accentDark[0]} strokeWidth="17" />
          <rect {...hoop} fill="none" stroke={shades.accent[0]} strokeWidth="12" />
        </>
      )}
      {toured > 0 && (
        // Se prenden de abajo hacia arriba, tantas como lo que hizo.
        <g style={{ clipPath: `inset(${Math.round((1 - toured) * 100)}% -5% -5% -5%)` }}>
          <rect {...bulbs} stroke={GOLD[2]} strokeWidth="23" opacity=".34" />
          <rect {...bulbs} stroke={GOLD[1]} strokeWidth="14" opacity=".85" />
          <rect {...bulbs} stroke="#fffae6" strokeWidth="8.6" />
        </g>
      )}
    </svg>
  );
}
