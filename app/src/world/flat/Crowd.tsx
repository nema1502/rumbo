// La gente de la isla dibujada: una figura por persona, ni una más. Adentro, quienes entraron; en el aro, quienes faltan.
import { decodeCharacter, wear } from "../../components/scene/person/character.ts";
import type { FlatColor, Paint } from "./palette.ts";
import type { RingSide } from "./Compass.tsx";
import type { ThemeId } from "../types.ts";
import { RING, SUNFLOWER, bearing, round, type Point } from "./view.ts";

/** Con más gente que esta el dibujo ya no suma nada: los números dicen el total. */
const MOST = 300;
const CLOTHES: readonly FlatColor[] = ["accent", "teal", "gold", "sky", "cream", "accentLight", "bloom"];
const SKINS: readonly FlatColor[] = ["wood", "skin", "woodDark", "coffee"];

export interface Figure extends Point {
  key: string;
  /** Su lugar en la fila: de ahí salen su ropa y su cara, para que cada quien se vea siempre igual. */
  index: number;
}

/** Dónde se para cada persona que entró: alrededor del centro, y más lejos cuantas más son. */
export function insideFigures(count: number): Figure[] {
  const shown = Math.min(MOST, count);
  const spread = Math.max(80, shown);
  return Array.from({ length: shown }, (_, index) => {
    const spot = bearing(index * SUNFLOWER, 32 + 58 * Math.sqrt((index + 0.5) / spread));
    return { key: `in ${index}`, index, ...spot };
  });
}

/** Con más gente que esta, una sola fila en el aro se vuelve una soga: van dos, intercaladas. */
const MOST_IN_A_ROW = 110;

/** Quienes faltan esperan sobre el aro, repartidos en toda la vuelta desde el frente. */
export function waitingFigures(count: number): Figure[] {
  const shown = Math.min(MOST, count);
  const rows = shown > MOST_IN_A_ROW ? 2 : 1;
  const middle = (RING.outer + RING.inner) / 2;
  return Array.from({ length: shown }, (_, index) => {
    const row = rows === 1 ? 0 : index % 2 === 0 ? 5 : -5;
    const spot = bearing(180 + ((index + 0.5) / shown) * 360, middle + row);
    return { key: `out ${index}`, index, x: spot.x, y: spot.y + 2 };
  });
}

/** Una persona de cuatro o cinco píxeles: el cuerpo y la cabeza. Sin pintar si todavía es un lugar libre. */
export function Person({ c, figure, painted, code }: { c: Paint; figure: Figure; painted: boolean; code?: string | null }) {
  const own = painted ? decodeCharacter(code) : null;
  const chosen = own && wear(own);
  const { x, y, index } = figure;
  const [body, head] = painted ? [CLOTHES[(index * 3) % CLOTHES.length]!, SKINS[(index * 5) % SKINS.length]!] : (["blank", "blankLight"] as const);
  return (
    <>
      <path d={`M${round(x)} ${round(y - 2.4)}v-3.6`} stroke={chosen?.top ?? c(body)} strokeWidth="6" strokeLinecap="round" />
      <circle cx={round(x)} cy={round(y - 10.4)} r="3" fill={chosen?.skin ?? c(head)} />
    </>
  );
}

interface RingCrowdProps {
  c: Paint;
  theme: ThemeId;
  figures: readonly Figure[];
  side: RingSide;
  painted: boolean;
}

/** Los que están de un lado del aro: atrás se dibujan antes que la isla, y adelante, después. En el espacio, con casco. */
export function RingCrowd({ c, theme, figures, side, painted }: RingCrowdProps) {
  const here = figures.filter(({ y }) => y < 0 === (side === "back")).sort((a, b) => a.y - b.y);
  // Un punto gordo por cabeza, todos en un solo trazo.
  const heads = (dx: number, dy: number) => here.map(({ x, y }) => `M${round(x + dx)} ${round(y - 10.4 + dy)}h.01`).join("");
  return (
    <>
      {here.map((figure) => <Person key={figure.key} c={c} figure={figure} painted={painted} />)}
      {theme === "orbit" && here.length > 0 && (
        <g stroke={c("waterLight")} strokeLinecap="round">
          <path d={heads(0, 0)} strokeWidth="10.5" opacity=".36" />
          <path d={heads(-2.2, -2.2)} strokeWidth="2.4" opacity=".9" />
        </g>
      )}
    </>
  );
}
