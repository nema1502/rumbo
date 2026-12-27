// El suelo del camino: un pedazo de la isla del evento, con su mar o su espacio alrededor y el sendero encima. Lo andado va
// pintado de naranja y termina en los pies de la persona. Los lugares van arriba, en HTML (PathStop.tsx).
import { Flag } from "../../../world/flat/Marks.tsx";
import { PLANTS, type PlantId } from "../../../world/flat/Nature.tsx";
import type { Paint } from "../../../world/flat/palette.ts";
import { FLAG, SUNFLOWER, blotch, round, smoothPath, type Point } from "../../../world/flat/view.ts";
import type { ThemeId, WorldLook } from "../../../world/types.ts";
import { BOARD_WIDTH, standingAfter, type Track } from "./track.ts";

interface PathGroundProps {
  c: Paint;
  look: WorldLook;
  track: Track;
  /** Cuántas paradas ya visitó. */
  walked: number;
}

/** El contorno de la tierra, a `inset` del borde del dibujo: un rectángulo muy redondeado, con la orilla despareja. */
function shoreline(height: number, inset: number): string {
  const steps = 52;
  const [halfWidth, halfHeight] = [BOARD_WIDTH / 2 - inset, height / 2 - inset];
  const squared = (value: number) => Math.sign(value) * Math.abs(value) ** 0.36;
  const points = Array.from({ length: steps }, (_, i): Point => {
    const angle = (i / steps) * Math.PI * 2;
    const ripple = 2.2 * Math.sin(3 * angle + 1.1) + 1.8 * Math.sin(7 * angle + 0.4) + 1.1 * Math.sin(11 * angle);
    return { x: BOARD_WIDTH / 2 + squared(Math.cos(angle)) * (halfWidth + ripple), y: height / 2 + squared(Math.sin(angle)) * (halfHeight + ripple) };
  });
  return smoothPath(points);
}

/** Lo que rodea a la tierra: el agua con sus manchas claras o, en el espacio, las estrellas. */
function Around({ c, theme, height }: { c: Paint; theme: ThemeId; height: number }) {
  if (theme === "island") return <path d={blotch(4, height * 0.72, 60, 90, 2) + blotch(396, height * 0.28, 60, 80, 5)} fill={c("deepLight")} />;
  const stars = Array.from({ length: 60 }, (_, i) => `M${round((i * SUNFLOWER) % BOARD_WIDTH)} ${round((i * 61.8) % height)}h.1`);
  return <path d={stars.join("")} stroke={c("foam")} strokeWidth="1.8" strokeLinecap="round" opacity=".8" />;
}

/** El pasto y su orilla, de afuera hacia adentro. */
function Ground({ c, theme, height }: { c: Paint; theme: ThemeId; height: number }) {
  const isFloating = theme === "orbit";
  return (
    <>
      {isFloating ? (
        <path d={shoreline(height, 9)} fill={c("shoreDark")} transform="translate(0 7)" />
      ) : (
        <>
          <path d={shoreline(height, 2)} fill={c("shallow")} opacity=".6" />
          <path d={shoreline(height, 6)} fill={c("foam")} />
        </>
      )}
      <path d={shoreline(height, 9)} fill={c("shoreDark")} transform="translate(0 2)" />
      <path d={shoreline(height, 9)} fill={c("shore")} />
      <path d={shoreline(height, 15)} fill={c("groundDark")} />
      <path d={shoreline(height, 15)} fill={c("ground")} transform="translate(0 -2.5)" />
    </>
  );
}

/** Lo que crece entre los lugares: solo adorno, siempre en los huecos y atrás del sendero. */
function Garden({ c, track }: { c: Paint; track: Track }) {
  const [first, second] = [track.stops[0]!.y, track.stops.at(-1)!.y];
  const columns = track.stops.filter(({ y }) => y === first).map(({ x }) => x);
  const gaps = columns.slice(1).map((x, i) => (x + columns[i]!) / 2);
  const kinds: readonly PlantId[] = second > first ? ["toborochi", "palm", "tajibo"] : ["bush", "tajibo", "bush"];
  const row = second > first ? second - 26 : first - 24;
  return gaps.map((x, i) => {
    const kind = kinds[i % kinds.length]!;
    const Plant = PLANTS[kind];
    return (
      <g key={x} transform={`translate(${round(x)} ${round(row - (i % 2) * 7)}) scale(.82)`}>
        <Plant c={c} />
      </g>
    );
  });
}

/** Dónde está la persona: el mismo pin que la marca en la isla. */
function You({ c, x, y }: { c: Paint } & Point) {
  return (
    <g className="path-you" style={{ transform: `translate(${round(x)}px, ${round(y)}px)` }}>
      <ellipse rx="8" ry="3" fill={c("shadow")} opacity=".3" />
      <g className="flat-viewer">
        <path d="M0-1C-4-8-11-12-11-19.5a11 11 0 0 1 22 0C11-12 4-8 0-1Z" fill={c("point")} stroke={c("foam")} strokeWidth="2.4" strokeLinejoin="round" />
        <circle cy="-22.5" r="3.4" fill={c("foam")} />
        <path d="M-5.9-13.3a5.9 5.1 0 0 1 11.8 0Z" fill={c("foam")} />
      </g>
    </g>
  );
}

export function PathGround({ c, look, track, walked }: PathGroundProps) {
  const { height, line, length, flag } = track;
  const { theme } = look;
  const you = standingAfter(track, walked);
  return (
    <svg className="path-ground" viewBox={`0 0 ${BOARD_WIDTH} ${height}`} aria-hidden="true">
      <rect width={BOARD_WIDTH} height={height} fill={c("deep")} />
      <Around c={c} theme={theme} height={height} />
      <Ground c={c} theme={theme} height={height} />
      <Garden c={c} track={track} />
      <g fill="none" strokeLinecap="round">
        <path d={line} stroke={c("groundDark")} strokeWidth="22" opacity=".5" />
        <path d={line} stroke={c("path")} strokeWidth="17" />
        <path d={line} stroke={c("woodDark")} strokeWidth="4" strokeDasharray="0 10" opacity=".5" />
        <path className="path-walked" d={line} stroke={c("point")} strokeWidth="8.5" strokeDasharray={round(length)} strokeDashoffset={round(length - you.reach)} />
      </g>
      {flag && (
        <g transform={`translate(${round(flag.x - FLAG.base.x)} ${round(flag.y - FLAG.base.y)})`}>
          <Flag c={c} look={look} mini={false} />
        </g>
      )}
      <You c={c} x={you.x} y={you.y} />
    </svg>
  );
}
