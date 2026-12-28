// La insignia de haber estado, dibujada: una medalla de oro con el aro de la brújula del color del evento, su isla adentro, la luz de la
// hora en que esa persona entró, su número de llegada en relieve y el nombre del evento grabado. Es un solo dibujo para el sello de la credencial, su ventana, su
// página y las imágenes (picture.tsx): no usa hooks, ni hoja de estilos, ni degradés, que next/og no siempre entiende. El metal brilla
// porque cada pedacito del borde mira para otro lado.
import { ACCENTS } from "../../world/flat/palette.ts";
import { FlatMap } from "../../world/flat/Island.tsx";
import { RING, VIEW, lying } from "../../world/flat/view.ts";
import type { AccentId, OptionalPlaceId, WorldLook } from "../../world/types.ts";
import { DIGITS } from "./digits.ts";
import { LEGEND_FLOOR, engrave } from "./legend.ts";

/** El papel de la medalla: el 0, 0 es su centro. */
export const MEDAL = { reach: 130 } as const;

export interface MedalFace {
  look: WorldLook;
  places: readonly OptionalPlaceId[];
  /** El cielo de su hora, de afuera hacia adentro (pass/glow/sky.ts). */
  sky: readonly string[];
  /** De noche la isla tiene sus luces prendidas. */
  isNight: boolean;
  /** El de llegada. Null si no se sabe. */
  number: number | null;
  /** Lo que va grabado en el aro (legend.ts). Null: van las marcas solas. */
  legend: string | null;
}

type Shades = readonly [dark: string, mid: string, light: string];
const GOLD: Shades = ["#b87716", "#f5c451", "#fff0bd"];
const EDGE = "#7d4c0c";
const CREAM = "#fff7ec";

/** Los radios, de afuera hacia adentro. */
const [ROSE, RIM, HOOP, BEZEL, HOLE] = [101, 103, 94, 72, 66];
/** El papel del revés. */
const BACK = 84;
const POINTS = 32;
/** Para dónde apunta la aguja de la marca, en grados desde arriba. */
const HEADING = 35;
/** De dónde viene la luz: de arriba a la izquierda, como en la isla. */
const SUN = -40;

const num = (value: number): string => String(Math.round(value * 10) / 10);
const rad = (degrees: number): number => (degrees * Math.PI) / 180;
const at = (degrees: number, radius: number): string => `${num(Math.sin(rad(degrees)) * radius)} ${num(-Math.cos(rad(degrees)) * radius)}`;

function mix(from: string, to: string, share: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * share).toString(16).padStart(2, "0")).join("")}`;
}

/** El color de un metal según cuánto mira a la luz, de 0 a 1. */
const shine = ([dark, mid, light]: Shades, facing: number): string => (facing < 0.5 ? mix(dark, mid, facing * 2) : mix(mid, light, facing * 2 - 1));

/** Un aro de metal pulido: el brillo principal, y otro más chico del otro lado. `flip` si el borde mira para adentro. */
function Rim({ from, to, flip = false }: { from: number; to: number; flip?: boolean }) {
  const facets = 60;
  const step = 360 / facets;
  const middle = (from + to) / 2;
  return Array.from({ length: facets }, (_, i) => {
    const turn = i * step;
    const angle = rad(turn - SUN + (flip ? 180 : 0));
    const facing = 0.36 + 0.34 * Math.cos(angle) + 0.3 * Math.max(0, Math.cos(2 * angle)) ** 6;
    return <path key={i} d={`M${at(turn - 0.6, middle)}A${num(middle)} ${num(middle)} 0 0 1 ${at(turn + step + 0.6, middle)}`} fill="none" stroke={shine(GOLD, Math.min(1, facing))} strokeWidth={num(from - to)} />;
  });
}

const tallOf = (i: number): number => (i % 8 === 0 ? 125 : i % 4 === 0 ? 121 : i % 2 === 0 ? 117 : 111);

/** El borde de la rosa, de una sola pieza: es también el canto y el revés de la medalla. */
export const SILHOUETTE = `M${Array.from({ length: POINTS }, (_, i) => `${at((i * 360) / POINTS, tallOf(i))}L${at(((i + 0.5) * 360) / POINTS, ROSE)}`).join("L")}Z`;

/** Las puntas, cada una en dos caras: una que mira a la luz y otra que no. */
function Rose() {
  const half = 180 / POINTS;
  return Array.from({ length: POINTS }, (_, i) => {
    const turn = (i * 360) / POINTS;
    return [-1, 1].map((side) => {
      const facing = 0.45 + 0.42 * Math.cos(rad(turn + side * 80 - SUN));
      return <path key={`${i} ${side}`} d={`M${at(turn, tallOf(i))}L${at(turn + side * half, ROSE)}L${at(turn, ROSE - 6)}Z`} fill={shine(GOLD, facing)} />;
    });
  });
}

/** Lo que se aparta una marca de lo grabado, en grados. */
const CLEAR = 4;

/** El aro de la brújula: sus marcas, las cuatro de los rumbos y, donde va el nombre del evento, sus letras. */
function Hoop({ color, dark, legend }: { color: string; dark: string; legend: string | null }) {
  const engraved = legend ? engrave(legend) : null;
  const isFree = (degrees: number) => !engraved || ![degrees, degrees - 360].some((turn) => turn > engraved.from - CLEAR && turn < engraved.to + CLEAR);
  const marks = (count: number, from: number, to: number, isWanted: (i: number) => boolean) =>
    Array.from({ length: count }, (_, i) => i).filter((i) => isWanted(i) && isFree((i * 360) / count)).map((i) => `M${at((i * 360) / count, from)}L${at((i * 360) / count, to)}`).join("");
  return (
    <>
      <circle r={HOOP} fill={dark} />
      <circle r={HOOP - 2.5} cy="1.5" fill={color} />
      <path d={marks(72, 89, 83.5, (i) => i % 6 !== 0)} stroke={CREAM} strokeWidth="1.5" opacity=".8" />
      <path d={marks(12, 89.5, 79, (i) => i % 3 !== 0)} stroke={CREAM} strokeWidth="2.6" strokeLinecap="round" />
      <path d={marks(4, 89.5, 77, () => true)} stroke={GOLD[2]} strokeWidth="5" strokeLinecap="round" />
      {engraved?.cuts.map(({ path, turn, x, y }, i) => (
        <path key={i} d={path} transform={`rotate(${num(turn)}) translate(0 ${-LEGEND_FLOOR}) scale(${engraved.scale.toFixed(4)}) translate(${num(x)} ${y})`} fill={GOLD[2]} />
      ))}
    </>
  );
}

/** La aguja de la marca, entera: atraviesa el aro por detrás de la isla y del número, y la punta es siempre naranja. */
const NEEDLE = { reach: 129, tail: 127, half: 27 };

function Needle() {
  const { reach: tip, tail, half } = NEEDLE;
  return (
    <g transform={`rotate(${HEADING})`} strokeLinejoin="round">
      <path d={`M0-${tip} ${half} 0 0 ${tail}-${half} 0Z`} fill={CREAM} stroke={CREAM} strokeWidth="5" />
      <path d={`M0-${tip}V0H-${half}Z`} fill="#ff7a45" />
      <path d={`M0-${tip}V0H${half}Z`} fill="#cf430f" />
      <path d={`M0 ${tail}V0H-${half}Z`} fill={CREAM} />
      <path d={`M0 ${tail}V0H${half}Z`} fill="#d8c8ab" />
    </g>
  );
}

/** La isla ocupa la mitad de abajo, y se le sale un poco al marco. */
export const ISLE_IN_MEDAL = { scale: 178 / VIEW.width, y: 40 } as const;
const STARS = "M-150-20h.1M-128 34h.1M-96 72h.1M-60 96h.1M150-24h.1M138 40h.1M104 76h.1M64 100h.1M-104-60h.1M116-58h.1M-158 12h.1M160 14h.1M22 112h.1M-20 108h.1";

function Isle({ look, places, isNight }: Pick<MedalFace, "look" | "places" | "isNight">) {
  const { scale, y } = ISLE_IN_MEDAL;
  const drawing = FlatMap({ look, places, light: isNight ? "night" : "day", mini: true, paperFlag: true });
  return (
    <g transform={`translate(0 ${y}) scale(${scale.toFixed(3)})`}>
      {/* La que flota no tiene mar: adentro de su aro se ve el espacio, y no lo que hay detrás */}
      {look.theme === "orbit" && (
        <g>
          <ellipse {...lying(RING.inner + 2)} fill="#16264a" />
          <path d={STARS} stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity=".7" />
        </g>
      )}
      {drawing.props.children}
    </g>
  );
}

/** Cuánto mide el número de ancho y de alto, como mucho, y dónde pisa. */
const NUMBER = { width: 124, height: 68, floor: 5 };

/** Un destello: una franja ancha y una fina al lado, inclinadas, como las del número de la credencial. */
const glint = (x: number): string => `M${num(x - 28)} 6L${num(x + 18)}-74h14L${num(x - 14)} 6ZM${num(x - 9)} 6L${num(x + 37)}-74h4.5L${num(x - 4.5)} 6Z`;

/** El número, en relieve: el canto hacia abajo, un borde que lo separa de lo de atrás, la cara con sus destellos y el filo de luz. */
function Count({ value, accent }: { value: number; accent: AccentId }) {
  const digits = [...String(value)].map((digit) => DIGITS[digit]!);
  const wide = digits.reduce((sum, digit) => sum + digit.wide - 1.5, 0);
  const scale = Math.min(NUMBER.width / wide, NUMBER.height / 66);
  let x = -wide / 2;
  const places = digits.map((digit) => {
    const here = x;
    x += digit.wide - 1.5;
    return { ...digit, x: here };
  });
  const row = (dy: number, paint: object) => places.map(({ path, x: left }, i) => <path key={i} d={path} transform={`translate(${num(left)} ${dy})`} {...paint} />);
  const edge = accent === "yellow" ? "#1c3252" : ACCENTS[accent].accentDark[1];
  const outline = { fill: edge, stroke: edge, strokeWidth: 9, strokeLinejoin: "round" as const };
  // Con cuatro cifras es más bajo: sube a la mitad de su lugar, y no queda pegado a la isla
  const floor = NUMBER.floor - (NUMBER.height - 66 * scale) / 2;
  // Si en la página hay dos medallas iguales, el recorte también es el mismo
  const cutout = `cifras-${value}`;
  const glints = digits.length > 1 ? glint(-wide * 0.31) + glint(wide * 0.21) : glint(-6);
  return (
    <g transform={`translate(0 ${num(floor)}) scale(${scale.toFixed(3)})`}>
      {row(6, outline)}
      {row(0, outline)}
      {[5, 4, 3, 2, 1].map((dy) => <g key={dy}>{row(dy, { fill: "#a86a10" })}</g>)}
      {row(-1.2, { fill: GOLD[2] })}
      {row(0.4, { fill: GOLD[1] })}
      <clipPath id={cutout}>{row(0.4, {})}</clipPath>
      <path d={glints} fill={GOLD[2]} clipPath={`url(#${cutout})`} />
    </g>
  );
}

/** El cielo de su hora, con sus rayos. */
function Sky({ sky }: Pick<MedalFace, "sky">) {
  const beams = Array.from({ length: 12 }, (_, i) => `M0 0L${at(i * 30, HOLE)}A${HOLE} ${HOLE} 0 0 1 ${at(i * 30 + 15, HOLE)}Z`).join("");
  return (
    <>
      {sky.map((color, i) => <circle key={color} r={HOLE - i * 12.5} fill={color} />)}
      <path d={beams} fill="#ffffff" opacity=".16" />
    </>
  );
}

/** El metal: las puntas, el aro, el cielo y la aguja. */
function Metal({ look, sky, legend }: Pick<MedalFace, "look" | "sky" | "legend">) {
  const { accent, accentDark } = ACCENTS[look.accent];
  // El amarillo sobre el oro no se ve: ese aro va de tinta
  const [color, dark] = look.accent === "yellow" ? ["#1c3252", "#0b1626"] : [accent[0], accentDark[0]];
  return (
    <>
      <path d={SILHOUETTE} transform="translate(0 5)" fill={EDGE} />
      <Rose />
      <circle r={RIM + 0.5} fill={EDGE} />
      <Rim from={RIM} to={HOOP} />
      <Hoop color={color} dark={dark} legend={legend} />
      <Rim from={BEZEL + 1} to={HOLE - 1} flip />
      <Sky sky={sky} />
      <Needle />
    </>
  );
}

/** Lo que va adentro del <svg>. */
export function MedalArt({ look, places, sky, isNight, number, legend }: MedalFace) {
  return (
    <>
      <Metal look={look} sky={sky} legend={legend} />
      <Isle look={look} places={places} isNight={isNight} />
      {number !== null && <Count value={number} accent={look.accent} />}
    </>
  );
}

const { reach } = MEDAL;
export const MEDAL_BOX = `${-reach} ${-reach} ${2 * reach} ${2 * reach}`;
const paper = { viewBox: MEDAL_BOX, "aria-hidden": true } as const;

/** Entera, en una página. Lleva un borde de calcomanía, como la persona en la credencial: abajo puede haber cualquier cosa. */
export function Medal(face: MedalFace) {
  return (
    <svg className="medal" {...paper}>
      <path d={SILHOUETTE} transform="translate(0 2.5)" fill={CREAM} stroke={CREAM} strokeWidth="13" strokeLinejoin="round" />
      <MedalArt {...face} />
    </svg>
  );
}

/** La misma, en tres planos: al inclinarla (Coin.tsx), la isla y el número salen del metal. */
export function DeepMedal({ look, places, sky, isNight, number, legend }: MedalFace) {
  return (
    <>
      <svg className="medal" {...paper}>
        <Metal look={look} sky={sky} legend={legend} />
      </svg>
      <i className="coin-sheen" />
      <svg className="medal" {...paper}>
        <Isle look={look} places={places} isNight={isNight} />
      </svg>
      <svg className="medal" {...paper}>
        {number !== null && <Count value={number} accent={look.accent} />}
      </svg>
    </>
  );
}

/** El revés: el mismo canto y, en el medio, un papel donde escribir. */
export function MedalBack({ look }: Pick<MedalFace, "look">) {
  const { accent, accentDark } = ACCENTS[look.accent];
  return (
    <svg className="medal" {...paper}>
      <Rose />
      <circle r={RIM + 0.5} fill={EDGE} />
      <Rim from={RIM} to={HOOP + 1} />
      <circle r={HOOP + 1} fill={accentDark[0]} />
      <circle r={HOOP - 1} cy="1" fill={accent[0]} />
      <Rim from={BACK + 3} to={BACK - 1} flip />
      <circle r={BACK - 1} fill={CREAM} />
    </svg>
  );
}

/** El canto, para que tenga cuerpo al darse vuelta. */
export function MedalEdge() {
  return (
    <svg className="medal" {...paper}>
      <path d={SILHOUETTE} fill="#a86a10" />
    </svg>
  );
}

/** El lugar de la medalla en la credencial, vacío, como el de una figurita que falta. Adentro busca la aguja (.seal-print, en badge.css). */
export function MedalSlot({ look }: Pick<MedalFace, "look">) {
  const deep = ACCENTS[look.accent].accentDark[1];
  return (
    <svg className="medal" {...paper}>
      <path d={SILHOUETTE} fill={mix(deep, "#000000", 0.4)} stroke={CREAM} strokeWidth="4" strokeLinejoin="round" />
      <path d={SILHOUETTE} transform="translate(0 4.5) scale(0.95)" fill={deep} />
    </svg>
  );
}

/** El destello del golpe: la silueta de la medalla, que se estira por detrás de ella. */
export function MedalFlash() {
  return (
    <svg className="medal" {...paper}>
      <path d={SILHOUETTE} fill={GOLD[2]} />
    </svg>
  );
}
