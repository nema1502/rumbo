// La brújula de Rumbo, que es la mesa donde está todo: el aro que rodea a la isla y, en el centro, la plaza con su rosa,
// su aguja y su guirnalda.
import type { Paint } from "./palette.ts";
import { HEADING, RING, TILT, bearing, lying, round, type Point } from "./view.ts";

/** Las marcas de una esfera, desde un radio hasta otro. Se piden las que se quieran por su número. */
function dialMarks(count: number, from: number, to: number, isWanted: (mark: number) => boolean = () => true): string {
  return Array.from({ length: count }, (_, i) => i)
    .filter(isWanted)
    .map((i) => {
      const degrees = (i * 360) / count;
      const [a, b] = [bearing(degrees, from), bearing(degrees, to)];
      return `M${round(a.x)} ${round(a.y)}L${round(b.x)} ${round(b.y)}`;
    })
    .join("");
}

// ---------- El aro ----------

const RING_MARKS = 72;
/** Cada cuántas marcas va una de las cuatro naranjas, que apuntan al fondo, al frente y a los costados. */
const MARKS_PER_QUARTER = RING_MARKS / 4;
/** El alto del aro: adelante se le ve la pared de afuera y atrás, la de adentro. */
const RING_HEIGHT = 9;

export type RingSide = "back" | "front";

/** Media vuelta por uno de los bordes del aro. */
function halfEdge(side: RingSide, radius: number): string {
  return `M${-radius} 0A${radius} ${round(radius * TILT)} 0 0 ${side === "back" ? 1 : 0} ${radius} 0`;
}

/** Las luces del aro en el espacio: una línea en cada borde y ventanitas en la pared que se ve de cada lado. */
export function RingLights({ c, side }: { c: Paint; side: RingSide }) {
  const wall = side === "back" ? RING.inner : RING.outer;
  return (
    <g fill="none">
      <path d={halfEdge(side, RING.outer) + halfEdge(side, RING.inner)} stroke={c("waterLight")} strokeWidth="1.5" />
      <path d={halfEdge(side, wall)} transform={`translate(0 ${RING_HEIGHT * 0.62})`} stroke={c("bulb")} strokeWidth="1.8" strokeDasharray="3 13" strokeDashoffset="-5" />
    </g>
  );
}

/** Medio aro acostado. */
function halfRing(side: RingSide): string {
  const { outer, inner } = RING;
  const [there, andBack] = side === "back" ? [1, 0] : [0, 1];
  const [outerRise, innerRise] = [round(outer * TILT), round(inner * TILT)];
  return `M${-outer} 0A${outer} ${outerRise} 0 0 ${there} ${outer} 0H${inner}A${inner} ${innerRise} 0 0 ${andBack} ${-inner} 0Z`;
}

/** El aro va en dos mitades: la de atrás se dibuja antes que la isla y la de adelante, después. */
export function Ring({ c, side, mini }: { c: Paint; side: RingSide; mini: boolean }) {
  // Las dos de los costados quedan justo en el corte: van con la mitad de adelante.
  const isHere = (mark: number) => Math.cos((mark * 2 * Math.PI) / RING_MARKS) > 0.001 === (side === "back");
  const isQuarter = (mark: number) => mark % MARKS_PER_QUARTER === 0;
  const small = dialMarks(RING_MARKS, RING.outer - 4, RING.outer - 10, (mark) => isHere(mark) && !isQuarter(mark));
  const quarters = dialMarks(RING_MARKS, RING.outer - 3, RING.inner + 4, (mark) => isHere(mark) && isQuarter(mark));
  return (
    <>
      <path d={halfRing(side)} fill={c("ringSide")} transform={`translate(0 ${RING_HEIGHT})`} />
      <path d={halfRing(side)} fill={c("ring")} />
      {!mini && <path d={small} stroke={c("tick")} strokeWidth="1.3" opacity=".75" />}
      <path d={quarters} stroke={c("point")} strokeWidth={mini ? 6 : 4} />
    </>
  );
}

/** Los focos del aro en la medianoche de fin de año: uno por segundo del último minuto. */
export const RING_LAMPS = 60;

/** Los que quedan prendidos. Se apagan como corre un reloj, desde el fondo. */
export function RingLamps({ side, lit }: { side: RingSide; lit: number }) {
  const lamps = Array.from({ length: RING_LAMPS }, (_, i) => bearing((i * 360) / RING_LAMPS, (RING.outer + RING.inner) / 2))
    .filter(({ y }, i) => i >= RING_LAMPS - lit && y < 0 === (side === "back"))
    .map(({ x, y }) => `M${round(x)} ${round(y - 3)}h.01`)
    .join("");
  return (
    <g className="flat-lamps" fill="none" strokeLinecap="round">
      <path d={lamps} stroke="#f5a623" strokeWidth="9" opacity=".3" />
      <path d={lamps} stroke="#f5c451" strokeWidth="5.4" />
      <path d={lamps} stroke="#fff3d2" strokeWidth="3" />
    </g>
  );
}

// ---------- La plaza ----------

const PLAZA_RADIUS = 56;
const PLAZA_MARKS = 40;

/**
 * El centro de la isla es la rosa de la brújula. La aguja apunta a la bandera del evento, con la punta siempre naranja. Con `spins`,
 * en la medianoche de fin de año, gira hasta el norte (world.css).
 */
export function Plaza({ c, mini, spins = false }: { c: Paint; mini: boolean; spins?: boolean }) {
  const needle = (
    <>
      <path d="M0-45 11 0 0-5-11 0Z" fill={c("point")} />
      <path d="M0 45-11 0 0 5 11 0Z" fill={c("plazaLine")} />
    </>
  );
  return (
    <>
      <ellipse cy="2.5" {...lying(PLAZA_RADIUS)} fill={c("creamShade")} />
      <ellipse {...lying(PLAZA_RADIUS)} fill={c("plaza")} />
      {!mini && <path d={dialMarks(PLAZA_MARKS, PLAZA_RADIUS - 4, PLAZA_RADIUS - 9)} stroke={c("plazaLine")} strokeWidth="1.2" opacity=".7" />}
      <ellipse {...lying(PLAZA_RADIUS - 12)} fill="none" stroke={c("plazaLine")} strokeWidth={mini ? 2.6 : 1.5} opacity=".8" />
      {spins ? (
        <g transform={`scale(1 ${TILT})`}>
          <g className="flat-needle" transform={`rotate(${HEADING})`}>{needle}</g>
        </g>
      ) : (
        <g transform={`scale(1 ${TILT}) rotate(${HEADING})`}>{needle}</g>
      )}
      {!mini && <Garland c={c} />}
    </>
  );
}

const LAMP_POSTS = 8;
const POST_HEIGHT = 21;
/** Cuánto cuelga el cable entre dos postes. */
const SAG = 11;
/** En qué partes de cada cable hay un foco. */
const BULBS = [0.2, 0.4, 0.6, 0.8];

/** Un punto de una curva de tres puntas, a esa parte del camino. */
function alongCurve(from: Point, bend: Point, to: Point, share: number): Point {
  const [a, b, d] = [(1 - share) ** 2, 2 * share * (1 - share), share ** 2];
  return { x: a * from.x + b * bend.x + d * to.x, y: a * from.y + b * bend.y + d * to.y };
}

/** La guirnalda de luces alrededor de la plaza: de noche se prende y alumbra el piso. */
function Garland({ c }: { c: Paint }) {
  const at = ({ x, y }: Point) => `${round(x)} ${round(y)}`;
  const tops = Array.from({ length: LAMP_POSTS }, (_, i) => {
    const { x, y } = bearing(((i + 0.5) * 360) / LAMP_POSTS, PLAZA_RADIUS + 7);
    return { x, y: y - POST_HEIGHT };
  });
  const cables = tops.map((from, i) => {
    const to = tops[(i + 1) % tops.length]!;
    return { from, to, bend: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + SAG } };
  });
  const bulbs = cables.flatMap(({ from, bend, to }) => BULBS.map((share) => `M${at(alongCurve(from, bend, to, share))}h.1`)).join("");
  return (
    <g fill="none" strokeLinecap="round">
      <g fill={c("gold")} opacity={c("glow")}>
        <ellipse {...lying(PLAZA_RADIUS + 34)} opacity=".13" />
        <ellipse {...lying(PLAZA_RADIUS + 12)} opacity=".16" />
      </g>
      <path d={tops.map((top) => `M${at(top)}v${POST_HEIGHT}`).join("")} stroke={c("ink")} strokeWidth="1.8" />
      <path d={cables.map(({ from, bend, to }) => `M${at(from)}Q${at(bend)} ${at(to)}`).join("")} stroke={c("ink")} strokeWidth=".7" opacity=".7" />
      <path d={bulbs} stroke={c("gold")} strokeWidth="6.5" strokeOpacity=".35" opacity={c("glow")} />
      <path d={bulbs} stroke={c("bulb")} strokeWidth="2.7" />
    </g>
  );
}
