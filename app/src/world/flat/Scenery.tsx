// Lo que rodea a los lugares: el cielo, el agua o el espacio, la tierra con su orilla, y el aro de la brújula. Todo va con
// colores llanos y sin identificadores: así se puede dibujar muchas veces en la misma página y sirve para una imagen.
import type { OptionalPlaceId, ThemeId } from "../types.ts";
import { coastline } from "./coast.ts";
import type { Paint } from "./palette.ts";
import { HEADING, RING, TILT, bearing, blotch, placeOnPaper, round, smoothPath, type Point } from "./view.ts";

// ---------- El cielo ----------

/** El cielo se pinta mucho más grande que el papel: así llena cualquier hueco sin que se vea dónde termina. */
const SKY = { x: -1400, y: -900, width: 2800, height: 1800 };

/** Estrellas de a puñados, siempre las mismas. El 137,5 las reparte parejo sin que se note un orden. */
function stars(count: number, seed: number): string {
  return Array.from({ length: count }, (_, i) => {
    const turn = ((i + seed) * 137.5 * Math.PI) / 180;
    const reach = 90 + 620 * Math.sqrt((i + 0.5) / count) + 14 * Math.sin(i * 3.3 + seed);
    return `M${Math.round(Math.cos(turn) * reach)} ${Math.round(Math.sin(turn) * reach * 0.7)}h.1`;
  }).join("");
}

const CLOUDS = [
  [-196, -132, 96, 26], [-158, -146, 70, 24], [196, 128, 92, 24], [330, -90, 130, 34], [-340, 60, 130, 32],
  [-560, -280, 240, 54], [-470, -300, 170, 48], [520, -330, 260, 56], [600, 240, 280, 60], [-600, 330, 260, 58],
].map(([x = 0, y = 0, width = 0, height = 0], i) => blotch(x, y, width, height, i + 1)).join("");
const NEBULAS = `${blotch(-150, -70, 420, 230, 2)}${blotch(190, 110, 400, 210, 5)}${blotch(-420, 210, 420, 260, 7)}${blotch(480, -190, 460, 260, 3)}`;

/** El fondo de una tapa: el color del evento con unas nubes o, en órbita, la noche con sus estrellas. */
export function Sky({ theme, c, mini }: { theme: ThemeId; c: Paint; mini: boolean }) {
  if (theme === "island") {
    return (
      <>
        <rect {...SKY} fill={c("tint")} />
        <path d={CLOUDS} fill={c("cloud")} opacity=".55" />
      </>
    );
  }
  return (
    <>
      <rect {...SKY} fill={c("deep")} />
      <path d={NEBULAS} fill={c("deepLight")} opacity=".55" />
      <g fill="none" stroke={c("foam")} strokeLinecap="round">
        {!mini && <path d={stars(200, 3)} strokeWidth="1.2" opacity=".55" />}
        <path d={stars(80, 41)} strokeWidth={mini ? 3 : 2} opacity=".75" />
        <path d={stars(24, 97)} strokeWidth={mini ? 4.6 : 3.2} />
      </g>
    </>
  );
}

// ---------- El aro de la brújula ----------

const TICKS = 72;
/** Cada cuántas marcas va una de las cuatro que apuntan a los costados. */
const TICKS_PER_SIDE = 18;

function ticks(from: number, to: number, isWanted: (tick: number) => boolean): string {
  return Array.from({ length: TICKS }, (_, i) => i)
    .filter(isWanted)
    .map((i) => {
      const [a, b] = [bearing((i * 360) / TICKS, from), bearing((i * 360) / TICKS, to)];
      return `M${round(a.x)} ${round(a.y)}L${round(b.x)} ${round(b.y)}`;
    })
    .join("");
}

/** Medio aro acostado: el de atrás va antes que la isla y el de adelante después, porque la isla está adentro. */
function halfRing(side: "back" | "front"): string {
  const { outer, inner } = RING;
  const [there, andBack] = side === "back" ? [1, 0] : [0, 1];
  return `M${-outer} 0A${outer} ${round(outer * TILT)} 0 0 ${there} ${outer} 0H${inner}A${inner} ${round(inner * TILT)} 0 0 ${andBack} ${-inner} 0Z`;
}

/** El alto del aro: adelante se le ve la pared de afuera y atrás, la de adentro. */
const RING_HEIGHT = 9;

export function Ring({ c, side, mini }: { c: Paint; side: "back" | "front"; mini: boolean }) {
  // Una marca del costado (90 o 270 grados) queda justo en el corte: va con la mitad de adelante.
  const isHere = (tick: number) => Math.cos((tick * 2 * Math.PI) / TICKS) > 0.001 === (side === "back");
  const isSide = (tick: number) => tick % TICKS_PER_SIDE === 0;
  return (
    <>
      <path d={halfRing(side)} fill={c("ringSide")} transform={`translate(0 ${RING_HEIGHT})`} />
      <path d={halfRing(side)} fill={c("ring")} />
      {!mini && <path d={ticks(RING.outer - 4, RING.outer - 10, (i) => isHere(i) && !isSide(i))} stroke={c("tick")} strokeWidth="1.3" opacity=".75" />}
      <path d={ticks(RING.outer - 3, RING.inner + 4, (i) => isHere(i) && isSide(i))} stroke={c("point")} strokeWidth={mini ? 6 : 4} />
    </>
  );
}

// ---------- El agua y el espacio ----------

/** Dónde hay manchas de agua más clara, en el papel: centro, ancho y alto. */
const PATCHES_OF_LIGHT = [[-110, -62, 80, 26], [-30, -104, 90, 16], [104, -66, 74, 24], [146, 22, 50, 30], [108, 84, 80, 22], [-6, 112, 90, 13], [-118, 78, 84, 24], [-154, 14, 40, 34]] as const;
const SEA_FOAM = "M-150-32h11M-96-92h13M-14-114h10M66-104h14M140-46h12M158 30h9M126 68h12M62 104h13M-58 108h12M-122 92h11M-160 48h10M-88 98h7M88-86h7M150 4h6M-166-6h7";

function Sea({ c, mini }: { c: Paint; mini: boolean }) {
  return (
    <>
      <ellipse rx={RING.inner} ry={RING.inner * TILT} fill={c("deep")} />
      <path d={PATCHES_OF_LIGHT.map(([x, y, width, height], i) => blotch(x, y, width, height, i + 1)).join("")} fill={c("deepLight")} />
      {!mini && <path d={SEA_FOAM} stroke={c("foam")} strokeWidth="1.8" strokeLinecap="round" opacity=".55" />}
    </>
  );
}

/** Los planetas que se ven lejos, afuera del aro. */
function Planets({ c }: { c: Paint }) {
  return (
    <>
      <g transform="translate(-172 -128)">
        <circle r="21" fill={c("accent")} />
        <path d="M-20-6C-8-2 8-2 20-6M-19 8C-8 12 8 12 19 8" fill="none" stroke={c("accentLight")} strokeWidth="4" strokeLinecap="round" opacity=".7" />
        <path d="M6-20A21 21 0 0 1 6 20 26 26 0 0 0 6-20Z" fill={c("accentDark")} />
        <path d="M-18-10C-34-2-38 6-33 10-24 17 24 3 33-9 37-15 30-18 17-13" fill="none" stroke={c("creamShade")} strokeWidth="3.4" strokeLinecap="round" />
      </g>
      <g transform="translate(192 118)">
        <circle r="13" fill={c("shoreDark")} />
        <path d="M-9-9A13 13 0 0 1 9 9 16 16 0 0 0-9-9Z" fill={c("shore")} opacity=".5" />
        <path d="M-4 3h.01M4 6h.01M-1-5h.01" stroke={c("shore")} strokeWidth="4" strokeLinecap="round" opacity=".6" />
      </g>
    </>
  );
}

// ---------- La tierra ----------

/** Cuántas direcciones se miran para dibujar la costa: en una miniatura no se notan más. */
const coastSteps = (mini: boolean): number => (mini ? 48 : 84);
/** Lo que sobresale la tierra del agua, y el pasto de la arena, en el papel. */
const SHORE_LIFT = 4;
const GROUND_LIFT = 3;

/** Lo que rodea la costa: el agua baja con su espuma o, en el espacio, el aire de la isla. */
export function Shallows({ c, theme, places, mini }: LandProps) {
  const contour = (offset: number) => smoothPath(coastline(places, offset, coastSteps(mini)));
  const air = theme === "orbit";
  return (
    <>
      <path d={contour(-1.9)} fill={c("shallow")} opacity={air ? 0.28 : 0.6} />
      <path d={contour(-1.1)} fill={c("shallowLight")} opacity={air ? 0.3 : 1} />
      {!air && <path d={contour(-0.42)} fill={c("foam")} />}
    </>
  );
}

/** La panza de piedra que cuelga de la isla en el espacio: la orilla de adelante, bajada y angostada, en facetas. */
function Underside({ c, coast }: { c: Paint; coast: readonly Point[] }) {
  // La costa se recorre desde el frente hacia la derecha: la parte de adelante es la última más la del comienzo.
  const edge = (pick: (a: Point, b: Point) => boolean) => coast.reduce((best, point, i) => (pick(point, coast[best]!) ? i : best), 0);
  const [right, left] = [edge((a, b) => a.x > b.x), edge((a, b) => a.x < b.x)];
  const every = Math.round(coast.length / 28);
  const front = [...coast.slice(left), ...coast.slice(0, right + 1)].filter((_, i) => i % every === 0);
  const hanging = front.map(({ x, y }, i) => {
    const middle = Math.sin((i / (front.length - 1)) * Math.PI);
    // La punta se esconde detrás del aro: si asomara por abajo, el aro parecería cortarla.
    const bottom = Math.min(y + 12 + 40 * middle + (i % 2 === 0 ? 5 : -5), RING.inner * TILT + 10);
    return { x: x * (0.97 - 0.2 * middle), y: bottom };
  });
  const at = ({ x, y }: Point) => `${round(x)} ${round(y)}`;
  return front.slice(1).map((point, i) => {
    const facet = `M${at(front[i]!)}L${at(point)}L${at(hanging[i + 1]!)}L${at(hanging[i]!)}Z`;
    // La luz viene de la izquierda: cada faceta oscurece un poco más hacia la derecha, y una de cada dos se aparta.
    const shade = 0.08 + 0.34 * (i / front.length) + (i % 2 === 0 ? 0.1 : 0);
    return (
      <g key={i}>
        <path d={facet} fill={c("shoreDark")} stroke={c("shoreDark")} strokeWidth="1" />
        <path d={facet} fill={c("shadow")} opacity={round(shade * 10) / 10} />
      </g>
    );
  });
}

interface LandProps {
  c: Paint;
  theme: ThemeId;
  places: readonly OptionalPlaceId[];
  mini: boolean;
}

export function Land({ c, theme, places, mini }: LandProps) {
  const coast = coastline(places, 0, coastSteps(mini));
  const [shore, ground] = [smoothPath(coast), smoothPath(coastline(places, 0.75, coastSteps(mini)))];
  const roads = ["gate" as const, ...places].filter((id) => id !== "fountain").map((id) => {
    const { x, y } = placeOnPaper(id);
    return `M0 0L${round(x)} ${round(y)}`;
  });
  return (
    <>
      {theme === "orbit" && <Underside c={c} coast={coast} />}
      <path d={shore} fill={c("shoreDark")} transform={`translate(0 ${SHORE_LIFT / 2})`} />
      <path d={shore} fill={c("shore")} transform={`translate(0 ${-SHORE_LIFT / 2})`} />
      <path d={ground} fill={c("groundDark")} transform={`translate(0 ${-SHORE_LIFT / 2})`} />
      <path d={ground} fill={c("ground")} transform={`translate(0 ${-SHORE_LIFT / 2 - GROUND_LIFT})`} />
      <path d={roads.join("")} stroke={c("path")} strokeWidth="15" strokeLinecap="round" fill="none" />
    </>
  );
}

/** El puente entre el aro y la puerta: se tiende cuando la inscripción abre. */
export function Bridge({ c }: { c: Paint }) {
  const { y } = placeOnPaper("gate");
  const [from, to] = [y + 16, (RING.inner + 4) * TILT];
  const planks = Array.from({ length: 7 }, (_, i) => round(from + ((i + 0.5) * (to - from)) / 7));
  return (
    <>
      <path d={`M-9 ${from}H9L11.5 ${to}H-11.5Z`} fill={c("wood")} />
      <path d={planks.map((plank) => `M-10.5 ${plank}H10.5`).join("")} stroke={c("woodDark")} strokeWidth="1.1" opacity=".7" />
      <path d={`M-9.5 ${from - 3}L-12 ${to - 4}M9.5 ${from - 3}L12 ${to - 4}`} stroke={c("cream")} strokeWidth="1.8" strokeLinecap="round" />
    </>
  );
}

// ---------- La plaza ----------

const PLAZA_RADIUS = 56;
const LAMP_POSTS = 8;
const POST_HEIGHT = 21;

/** La guirnalda de luces alrededor de la plaza: de noche se prende y alumbra el piso. */
function Garland({ c }: { c: Paint }) {
  const posts = Array.from({ length: LAMP_POSTS }, (_, i) => bearing(((i + 0.5) * 360) / LAMP_POSTS, PLAZA_RADIUS + 7));
  const spans = posts.map((post, i) => {
    const next = posts[(i + 1) % posts.length]!;
    const [from, to] = [post.y - POST_HEIGHT, next.y - POST_HEIGHT];
    const sag = { x: (post.x + next.x) / 2, y: (from + to) / 2 + 11 };
    /** Un punto del cable, a esa parte del camino entre los dos postes. */
    const along = (t: number) => `${round((1 - t) ** 2 * post.x + 2 * t * (1 - t) * sag.x + t * t * next.x)} ${round((1 - t) ** 2 * from + 2 * t * (1 - t) * sag.y + t * t * to)}`;
    return {
      cable: `M${round(post.x)} ${round(from)}Q${round(sag.x)} ${round(sag.y)} ${round(next.x)} ${round(to)}`,
      bulbs: [0.2, 0.4, 0.6, 0.8].map((t) => `M${along(t)}h.1`).join(""),
    };
  });
  const bulbs = spans.map((span) => span.bulbs).join("");
  return (
    <g fill="none" strokeLinecap="round">
      <g opacity={c("glow")}>
        <ellipse rx={PLAZA_RADIUS + 34} ry={(PLAZA_RADIUS + 34) * TILT} fill={c("gold")} opacity=".13" />
        <ellipse rx={PLAZA_RADIUS + 12} ry={(PLAZA_RADIUS + 12) * TILT} fill={c("gold")} opacity=".16" />
      </g>
      <path d={posts.map(({ x, y }) => `M${round(x)} ${round(y)}v${-POST_HEIGHT}`).join("")} stroke={c("ink")} strokeWidth="1.8" />
      <path d={spans.map((span) => span.cable).join("")} stroke={c("ink")} strokeWidth=".7" opacity=".7" />
      <path d={bulbs} stroke={c("gold")} strokeWidth="6.5" opacity={c("glow")} strokeOpacity=".35" />
      <path d={bulbs} stroke={c("bulb")} strokeWidth="2.7" />
    </g>
  );
}

/** El centro de la isla es la rosa de la brújula. La aguja apunta a la bandera del evento, con la punta siempre naranja. */
export function Plaza({ c, mini }: { c: Paint; mini: boolean }) {
  const inner = PLAZA_RADIUS - 12;
  return (
    <>
      <ellipse cy="2.5" rx={PLAZA_RADIUS} ry={PLAZA_RADIUS * TILT} fill={c("creamShade")} />
      <ellipse rx={PLAZA_RADIUS} ry={PLAZA_RADIUS * TILT} fill={c("plaza")} />
      {!mini && <path d={ticksOfPlaza(PLAZA_RADIUS - 4, PLAZA_RADIUS - 9)} stroke={c("plazaLine")} strokeWidth="1.2" opacity=".7" />}
      <ellipse rx={inner} ry={inner * TILT} fill="none" stroke={c("plazaLine")} strokeWidth={mini ? 2.6 : 1.5} opacity=".8" />
      <g transform={`scale(1 ${TILT}) rotate(${HEADING})`}>
        <path d="M0-45 11 0 0-5-11 0Z" fill={c("point")} />
        <path d="M0 45-11 0 0 5 11 0Z" fill={c("plazaLine")} />
      </g>
      {!mini && <Garland c={c} />}
    </>
  );
}

function ticksOfPlaza(from: number, to: number): string {
  const count = 40;
  return Array.from({ length: count }, (_, i) => {
    const [a, b] = [bearing((i * 360) / count, from), bearing((i * 360) / count, to)];
    return `M${round(a.x)} ${round(a.y)}L${round(b.x)} ${round(b.y)}`;
  }).join("");
}

/** Lo que hay adentro del aro, detrás de la isla. */
export function Surroundings({ c, theme, mini }: { c: Paint; theme: ThemeId; mini: boolean }) {
  return theme === "orbit" ? <Planets c={c} /> : <Sea c={c} mini={mini} />;
}
