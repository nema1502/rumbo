// El suelo del camino: un pedazo de la isla del evento, con su mar o su espacio alrededor y el sendero encima. Lo andado va
// pintado de naranja y termina en los pies de la persona. Los lugares van arriba, en HTML (PathStop.tsx).
import { Flag, PersonPin } from "../../../world/flat/Marks.tsx";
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
    return {
      x: BOARD_WIDTH / 2 + squared(Math.cos(angle)) * (halfWidth + ripple),
      y: height / 2 + squared(Math.sin(angle)) * (halfHeight + ripple),
    };
  });
  return smoothPath(points);
}

/** Lo que rodea a la tierra: el agua con sus manchas claras o, en el espacio, las estrellas. */
function Around({ c, theme, height }: { c: Paint; theme: ThemeId; height: number }) {
  if (theme === "island") {
    const lightWater = blotch(4, height * 0.72, 60, 90, 2) + blotch(396, height * 0.28, 60, 80, 5);
    return <path d={lightWater} fill={c("deepLight")} />;
  }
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

/** Qué crece en los huecos entre los lugares de la última fila. Con una sola fila va más bajito: ahí camina la persona. */
const PLANTS_IN_ONE_ROW: readonly PlantId[] = ["bush", "tajibo", "bush"];
const PLANTS_IN_TWO_ROWS: readonly PlantId[] = ["toborochi", "palm", "tajibo"];

/** Lo que crece atrás del sendero, en los huecos entre un lugar y otro. Es solo adorno. */
function Garden({ c, stops }: { c: Paint; stops: readonly Point[] }) {
  const [firstRow, lastRow] = [stops[0]!.y, stops.at(-1)!.y];
  const columns = stops.filter(({ y }) => y === firstRow).map(({ x }) => x);
  const kinds = lastRow > firstRow ? PLANTS_IN_TWO_ROWS : PLANTS_IN_ONE_ROW;
  return columns.slice(1).map((x, i) => {
    const Plant = PLANTS[kinds[i % kinds.length]!];
    const gap = { x: (x + columns[i]!) / 2, y: lastRow - 26 - (i % 2) * 7 };
    return (
      <g key={x} transform={`translate(${round(gap.x)} ${round(gap.y)}) scale(.82)`}>
        <Plant c={c} />
      </g>
    );
  });
}

/** Dónde está la persona. Va por estilo y no por atributo: así camina de un lugar al otro en vez de saltar (path.css). */
function You({ c, x, y }: { c: Paint } & Point) {
  return (
    <g className="path-you" style={{ transform: `translate(${round(x)}px, ${round(y)}px)` }}>
      <ellipse rx="8" ry="3" fill={c("shadow")} opacity=".3" />
      <g transform="scale(.86)">
        <PersonPin c={c} />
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
      <Garden c={c} stops={track.stops} />
      <g fill="none" strokeLinecap="round">
        <path d={line} stroke={c("groundDark")} strokeWidth="22" opacity=".5" />
        <path d={line} stroke={c("path")} strokeWidth="17" />
        <path d={line} stroke={c("woodDark")} strokeWidth="4" strokeDasharray="0 10" opacity=".5" />
        <path
          className="path-walked"
          d={line}
          stroke={c("point")}
          strokeWidth="8.5"
          strokeDasharray={round(length)}
          strokeDashoffset={round(length - you.reach)}
        />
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
