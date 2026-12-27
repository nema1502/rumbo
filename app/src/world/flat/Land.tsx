// La tierra de la isla. Todo sale de la costa (coast.ts), así que cambia con los lugares puestos: el agua baja, la arena,
// el pasto, los caminos y, cuando la isla flota en el espacio, la piedra que le cuelga.
import type { OptionalPlaceId, ThemeId } from "../types.ts";
import { coastline } from "./coast.ts";
import type { Paint } from "./palette.ts";
import { RING, TILT, placeOnPaper, round, smoothPath, type Point } from "./view.ts";

interface LandProps {
  c: Paint;
  theme: ThemeId;
  places: readonly OptionalPlaceId[];
  mini: boolean;
}

/** En cuántas direcciones se mira para dibujar la costa: en una miniatura no se notan más. */
const coastSteps = (mini: boolean): number => (mini ? 48 : 84);

/** A cuánto de la orilla empieza cada franja (coast.ts): los negativos están en el agua. */
const EDGE = { farWater: -1.9, nearWater: -1.1, foam: -0.42, shore: 0, ground: 0.75 };

/** Lo que rodea la costa: el agua baja con su espuma o, en el espacio, el aire de la isla. */
export function Shallows({ c, theme, places, mini }: LandProps) {
  const contour = (edge: number) => smoothPath(coastline(places, edge, coastSteps(mini)));
  const isAir = theme === "orbit";
  return (
    <>
      <path d={contour(EDGE.farWater)} fill={c("shallow")} opacity={isAir ? 0.28 : 0.6} />
      <path d={contour(EDGE.nearWater)} fill={c("shallowLight")} opacity={isAir ? 0.3 : 1} />
      {!isAir && <path d={contour(EDGE.foam)} fill={c("foam")} />}
    </>
  );
}

export function Land({ c, theme, places, mini }: LandProps) {
  const coast = coastline(places, EDGE.shore, coastSteps(mini));
  const shore = smoothPath(coast);
  const ground = smoothPath(coastline(places, EDGE.ground, coastSteps(mini)));
  const roads = [placeOnPaper("gate"), ...places.map(placeOnPaper)].map(({ x, y }) => `M0 0L${round(x)} ${round(y)}`).join("");
  // Cada capa va un poco más arriba que la de abajo, y se le ve el canto.
  return (
    <>
      {theme === "orbit" && <Underside c={c} coast={coast} />}
      <path d={shore} fill={c("shoreDark")} transform="translate(0 2)" />
      <path d={shore} fill={c("shore")} transform="translate(0 -2)" />
      <path d={ground} fill={c("groundDark")} transform="translate(0 -2)" />
      <path d={ground} fill={c("ground")} transform="translate(0 -5)" />
      <path d={roads} stroke={c("path")} strokeWidth="15" strokeLinecap="round" fill="none" />
    </>
  );
}

/** La orilla que se ve de frente, de izquierda a derecha, con unos pocos puntos: los cantos de la piedra. */
function frontOf(coast: readonly Point[]): Point[] {
  const indexOf = (isBetter: (a: Point, b: Point) => boolean) => coast.reduce((best, point, i) => (isBetter(point, coast[best]!) ? i : best), 0);
  const [right, left] = [indexOf((a, b) => a.x > b.x), indexOf((a, b) => a.x < b.x)];
  // La costa empieza en el frente y da la vuelta por la derecha: lo de adelante es su final y su comienzo.
  const front = [...coast.slice(left), ...coast.slice(0, right + 1)];
  const every = Math.round(coast.length / 28);
  return front.filter((_, i) => i % every === 0);
}

/** La panza de piedra que cuelga de la isla en el espacio: la orilla de adelante, bajada y angostada, en facetas. */
function Underside({ c, coast }: { c: Paint; coast: readonly Point[] }) {
  const front = frontOf(coast);
  // Hasta acá llega: detrás del aro. Si asomara por abajo, el aro parecería cortarla.
  const lowest = RING.inner * TILT + 10;
  const hanging = front.map(({ x, y }, i) => {
    const depth = Math.sin((i / (front.length - 1)) * Math.PI);
    const chip = i % 2 === 0 ? 5 : -5;
    return { x: x * (0.97 - 0.2 * depth), y: Math.min(y + 12 + 40 * depth + chip, lowest) };
  });
  const at = ({ x, y }: Point) => `${round(x)} ${round(y)}`;
  return front.slice(1).map((point, i) => {
    const facet = `M${at(front[i]!)}L${at(point)}L${at(hanging[i + 1]!)}L${at(hanging[i]!)}Z`;
    // La luz viene de la izquierda: hacia la derecha cada faceta va más oscura, y una de cada dos se aparta un poco.
    const shade = 0.08 + 0.34 * (i / front.length) + (i % 2 === 0 ? 0.1 : 0);
    return (
      <g key={i}>
        <path d={facet} fill={c("shoreDark")} stroke={c("shoreDark")} />
        <path d={facet} fill={c("shadow")} opacity={shade.toFixed(2)} />
      </g>
    );
  });
}

const PLANKS = 7;

/** El puente entre el aro y la puerta: se tiende cuando la inscripción abre. En el espacio es de luz. */
export function Bridge({ c, theme }: Pick<LandProps, "c" | "theme">) {
  const from = round(placeOnPaper("gate").y + 16);
  const to = round((RING.inner + 4) * TILT);
  const planks = Array.from({ length: PLANKS }, (_, i) => `M-10.5 ${round(from + ((i + 0.5) * (to - from)) / PLANKS)}h21`);
  const isLight = theme === "orbit";
  const [floor, joints, rails] = isLight ? (["water", "waterLight", "waterLight"] as const) : (["wood", "woodDark", "cream"] as const);
  return (
    <>
      {isLight && <path d={`M-14 ${from}H14L19 ${to}H-19Z`} fill={c("water")} opacity=".25" />}
      <path d={`M-9 ${from}H9L11.5 ${to}H-11.5Z`} fill={c(floor)} opacity={isLight ? 0.75 : 1} />
      <path d={planks.join("")} stroke={c(joints)} strokeWidth="1.1" opacity=".7" />
      <path d={`M-9.5 ${from - 3}L-12 ${to - 4}M9.5 ${from - 3}L12 ${to - 4}`} stroke={c(rails)} strokeWidth="1.8" strokeLinecap="round" />
    </>
  );
}
