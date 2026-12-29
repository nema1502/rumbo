// El cielo de una isla a cierta hora: el sol, o la luna, donde andaba en ese momento. Va detrás de <FlatMap>, en el mismo papel,
// así el sol asoma de verdad por atrás del aro.
import { partOf } from "@/components/scene/hour.ts";
import { VIEW } from "@/world/flat/view.ts";
import type { WorldLook } from "@/world/types.ts";
import { skyAt, starAt } from "./hour.ts";

/** Se pinta mucho más grande que el papel, para que llegue a los bordes sea del ancho que sea. */
const SKY = { x: -900, y: -700, width: 1800, height: 1400 };
/** Hasta dónde llega cada aro del resplandor, como la espuma alrededor de la isla. */
const HALOS = [150, 96, 54] as const;
/** De noche y en el espacio. Siempre las mismas, y ninguna abajo, que es donde se escribe. */
const STARS = "M-96-160h.1M-40-176h.1M36-158h.1M92-174h.1M214-92h.1M-214-92h.1M-216 84h.1M214 96h.1M12-202h.1";

export function HourSky({ look, hour }: { look: WorldLook; hour: number }) {
  const { x, y, isMoon } = starAt(hour);
  const { sky, halos, star } = skyAt(look, hour);
  return (
    <svg className="hour-sky" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`} aria-hidden="true">
      <rect {...SKY} fill={sky} />
      <g transform={`translate(${x} ${y})`}>
        {HALOS.map((radius, i) => (
          <circle key={radius} r={radius} fill={halos[i]} />
        ))}
        {isMoon ? <path d="M6-22A24 24 0 1 0 22 8 19 19 0 0 1 6-22Z" fill={star} /> : <circle r="27" fill={star} />}
      </g>
      {(look.theme === "orbit" || partOf(hour) === "night") && <path d={STARS} stroke="#fff" strokeWidth="3.4" strokeLinecap="round" opacity=".8" />}
    </svg>
  );
}
