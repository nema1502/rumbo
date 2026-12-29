// Lo que rodea a la isla en cada mundo: el mar adentro del aro, o el espacio con sus planetas, y el cielo de una tapa.
import type { ThemeId } from "../types.ts";
import type { Paint } from "./palette.ts";
import { RING, SUNFLOWER, blotch, lying } from "./view.ts";

type Spot = readonly [x: number, y: number, width: number, height: number];
const blotches = (spots: readonly Spot[]): string => spots.map(([x, y, width, height], i) => blotch(x, y, width, height, i + 1)).join("");

// ---------- El cielo ----------

/** Se pinta mucho más grande que el papel: así llena cualquier hueco sin que se vea dónde termina. */
const SKY = { x: -1400, y: -900, width: 2800, height: 1800 };

/** Las primeras, cerca de la isla, para las tapas; las otras, para una pantalla entera. */
const CLOUDS = blotches([
  [-196, -132, 96, 26], [-158, -146, 70, 24], [196, 128, 92, 24], [330, -90, 130, 34], [-340, 60, 130, 32],
  [-560, -280, 240, 54], [-470, -300, 170, 48], [520, -330, 260, 56], [600, 240, 280, 60], [-600, 330, 260, 58],
]);
const NEBULAS = blotches([[-150, -70, 420, 230], [190, 110, 400, 210], [-420, 210, 420, 260], [480, -190, 460, 260]]);

/** Un puñado de estrellas, siempre las mismas para el mismo número. Cerca del centro no van: ahí está la isla. */
function stars(count: number, seed: number): string {
  return Array.from({ length: count }, (_, i) => {
    const turn = ((i + seed) * SUNFLOWER * Math.PI) / 180;
    const reach = 90 + 620 * Math.sqrt((i + 0.5) / count) + 14 * Math.sin(i * 3.3 + seed);
    return `M${Math.round(Math.cos(turn) * reach)} ${Math.round(Math.sin(turn) * reach * 0.7)}h.1`;
  }).join("");
}

/** Con el eclipse la noche es casi negra en los dos mundos: del evento queda el color de sus nebulosas, y las estrellas grandes son de oro. */
const ECLIPSE_NIGHT = "#070a12";

/** El fondo de una tapa: el color del evento con unas nubes o, en órbita, la noche con sus estrellas. */
export function Sky({ theme, c, mini, isEclipse = false }: { theme: ThemeId; c: Paint; mini: boolean; isEclipse?: boolean }) {
  if (theme === "island" && !isEclipse) {
    return (
      <>
        <rect {...SKY} fill={c("tint")} />
        <path d={CLOUDS} fill={c("cloud")} opacity=".55" />
      </>
    );
  }
  return (
    <>
      <rect {...SKY} fill={isEclipse ? ECLIPSE_NIGHT : c("deep")} />
      <path d={NEBULAS} fill={c(isEclipse ? "tint" : "deepLight")} opacity=".55" />
      <g fill="none" stroke={c("foam")} strokeLinecap="round">
        {!mini && <path d={stars(200, 3)} strokeWidth="1.2" opacity=".55" />}
        <path d={stars(80, 41)} strokeWidth={mini ? 3 : 2} opacity=".75" />
        <path d={stars(24, 97)} stroke={isEclipse ? c("gold") : undefined} strokeWidth={mini ? 4.6 : 3.2} />
      </g>
    </>
  );
}

// ---------- El mar y el espacio ----------

/** Las manchas de agua más clara. */
const LIGHT_WATER = blotches([
  [-110, -62, 80, 26], [-30, -104, 90, 16], [104, -66, 74, 24], [146, 22, 50, 30],
  [108, 84, 80, 22], [-6, 112, 90, 13], [-118, 78, 84, 24], [-154, 14, 40, 34],
]);
/** Las crestas: rayitas acostadas, desparramadas. */
const RIPPLES =
  "M-150-32h11M-96-92h13M-14-114h10M66-104h14M140-46h12M158 30h9M126 68h12M62 104h13" +
  "M-58 108h12M-122 92h11M-160 48h10M-88 98h7M88-86h7M150 4h6M-166-6h7";

function Sea({ c, mini }: { c: Paint; mini: boolean }) {
  return (
    <>
      <ellipse {...lying(RING.inner)} fill={c("deep")} />
      <path d={LIGHT_WATER} fill={c("deepLight")} />
      {!mini && <path d={RIPPLES} stroke={c("foam")} strokeWidth="1.8" strokeLinecap="round" opacity=".55" />}
    </>
  );
}

/** Un planeta con anillo, del color del evento, que asoma por atrás del aro, y una luna. */
function Planets({ c }: { c: Paint }) {
  return (
    <>
      <g className="flat-planet" transform="translate(-112 -120) scale(1.55)">
        <circle r="26" fill={c("accentLight")} opacity=".16" />
        <circle r="21" fill={c("accent")} />
        <path d="M-18.5-6C-8-2 8-2 18.5-6M-17.5 8C-8 12 8 12 17.5 8" fill="none" stroke={c("accentLight")} strokeWidth="4" strokeLinecap="round" opacity=".7" />
        <path d="M6-20A21 21 0 0 1 6 20 26 26 0 0 0 6-20Z" fill={c("accentDark")} />
        <path d="M-18-10C-34-2-38 6-33 10-24 17 24 3 33-9 37-15 30-18 17-13" fill="none" stroke={c("creamShade")} strokeWidth="3.4" strokeLinecap="round" />
      </g>
      <g className="flat-moon" transform="translate(193 119) scale(1.3)">
        <circle r="13" fill={c("shoreDark")} />
        <path d="M-9-9A13 13 0 0 1 9 9 16 16 0 0 0-9-9Z" fill={c("shore")} opacity=".5" />
        <path d="M-4 3h.1M4 6h.1M-1-5h.1" stroke={c("shore")} strokeWidth="4" strokeLinecap="round" opacity=".6" />
      </g>
    </>
  );
}

export function Surroundings({ c, theme, mini }: { c: Paint; theme: ThemeId; mini: boolean }) {
  return theme === "orbit" ? <Planets c={c} /> : <Sea c={c} mini={mini} />;
}
