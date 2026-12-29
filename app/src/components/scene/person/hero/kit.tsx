// Lo que comparten las tres figuras de la credencial encendida (Coat, Cape y Street): las cuentas para mover trazos, la luz sobre cada
// color, la cara, el sombrero de saó, la falda larga y la hilera de agujas. Todo son planos duros de un solo color, sin degradés ni
// filtros: se copia a una imagen y a un video leyendo los estilos ya calculados (pass/glow/picture.ts).
import { PALM, shade, type PersonLook } from "../look.ts";

/** La laca negra, la del color del evento y la de cromo: las mismas de la credencial (pass/glow/finish.ts). */
export type HeroFinish = "black" | "color" | "chrome";
export interface HeroProps {
  look: PersonLook;
  finish: HeroFinish;
}

export const GOLD = "#F5C451";
/** Lo que recibe de cerca la aguja de su credencial. */
export const TIP = "var(--marca-punta)";

/* ---------- Cuentas ---------- */

/** Mueve cada punto de un trazo. Pide órdenes en mayúscula y hechas de pares: M, L, C, S, Q y Z. */
export const move = (d: string, to: (x: number, y: number) => readonly [number, number]): string =>
  d.replace(/(-?[\d.]+)(?: |(?=-))(-?[\d.]+)/g, (_, x: string, y: string) => to(Number(x), Number(y)).map((n) => Math.round(n * 10) / 10).join(" "));

/** Agrandar y correr una parte entera. */
export interface Spot {
  k: number;
  x: number;
  y: number;
}
export const settle = (d: string, { k, x, y }: Spot): string => move(d, (px, py) => [px * k + x, py * k + y]);
export const spotted = ({ k, x, y }: Spot): string => `translate(${x} ${y}) scale(${k})`;

type Point = readonly [x: number, y: number];
/** Una curva de tres puntos: por ahí corre un ruedo. */
export type Curve = readonly [Point, Point, Point];
/** El punto de la curva en t, corrido `off` hacia un costado y `on` hacia adelante. */
function along([a, b, c]: Curve, t: number, off = 0, on = 0): string {
  const s = 1 - t;
  const [x, y] = [0, 1].map((i) => s * s * a[i]! + 2 * s * t * b[i]! + t * t * c[i]!) as [number, number];
  const [dx, dy] = [0, 1].map((i) => 2 * s * (b[i]! - a[i]!) + 2 * t * (c[i]! - b[i]!)) as [number, number];
  const size = Math.hypot(dx, dy) || 1;
  return `${(x + (dx * on - dy * off) / size).toFixed(1)} ${(y + (dy * on + dx * off) / size).toFixed(1)}`;
}
const STEPS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
/** Una cinta que sigue la curva. */
export const strip = (curve: Curve, half: number, off = 0): string =>
  `M${STEPS.map((t) => along(curve, t, off - half)).join("L")}L${[...STEPS].reverse().map((t) => along(curve, t, off + half)).join("L")}Z`;

/* ---------- La luz sobre cada color ---------- */

const parts = (hex: string): number[] => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const hexOf = (values: readonly number[]): string => `#${values.map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")).join("")}`;
export const blend = (from: string, to: string, by: number): string => hexOf(parts(from).map((part, i) => part + (parts(to)[i]! - part) * by));
const brightness = (hex: string): number => parts(hex).reduce((sum, part, i) => sum + part * [0.3, 0.59, 0.11][i]!, 0) / 255;

/** En sombra. Oscurecer parejo ensucia: se saca más azul que rojo, y sigue siendo su color. */
export const dusk = (hex: string, by: number): string => hexOf(parts(hex).map((part, i) => part * (by + (1 - by) * [0.05, -0.05, -0.08][i]!)));
/** Con una lámpara encima: se acerca al crema, y así también se ve un pelo negro. */
export const lift = (hex: string, by: number): string => blend(hex, "#FFD0A0", by);
/** Lo mismo, pero que nunca quede tan oscuro que se pierda contra la ropa negra. */
export const seen = (hex: string, least: number): string => lift(hex, Math.max(0, least - brightness(hex)));

/** El pelo con el tono que lo separa de la piel: castaño sobre morena se fundía en la frente. Uno oscuro se oscurece y uno claro se aclara. */
function apart(hair: string, skin: string): string {
  const [own, theirs] = [brightness(hair), brightness(skin)];
  const isDyed = own > 0.4 && Math.max(...parts(hair)) - Math.min(...parts(hair)) > 60;
  if (isDyed || Math.hypot(...parts(hair).map((part, i) => part - parts(skin)[i]!)) > 92) return hair;
  return own > 0.6 ? blend(hair, "#F7F8FF", 0.6) : shade(hair, Math.min(1, Math.max(0.09, theirs - 0.23) / own));
}
/** La misma persona, con su pelo separado de su piel. Lo de tela o de palma queda como está. */
export const groomed = (look: PersonLook): PersonLook => ({
  ...look,
  hairColor: isCovered(look) ? look.hairColor : apart(look.hairColor, look.skin),
  under: look.under && { ...look.under, color: apart(look.under.color, look.skin) },
  ...(look.brim && { brim: apart(look.brim, look.skin) }),
});
const isCovered = ({ hair }: PersonLook): boolean => hair === "hat" || hair === "chullo" || hair === "headscarf";

/** Una tela en tres tonos: el suyo, donde le da la luz y donde no. */
export interface Fabric {
  mid: string;
  lit: string;
  dark: string;
}
/** Más oscura que esto es negra, y lo negro va siempre con oro. */
const BLACK = 0.1;
/** La tela de oro: la que lleva de forro el abrigo, y también la capa y la campera de quien eligió la ropa negra. */
export const GOLDEN: Fabric = { mid: "#D8952B", lit: "#FFE09A", dark: "#7A3F10" };
/** El forro de quien eligió su ropa. Null si le tocó por su nombre: ahí va el de siempre. */
export function liningOf({ vivid, top }: PersonLook): Fabric | null {
  if (!vivid) return null;
  if (brightness(top) < BLACK) return GOLDEN;
  const cloth = seen(top, 0.36);
  return { mid: dusk(cloth, 0.9), lit: lift(cloth, 0.32), dark: dusk(cloth, 0.43) };
}
/** Y su pantalón. El negro es el de siempre, que es de noche. */
export const trousersOf = ({ vivid, bottom }: PersonLook): Fabric | null => (vivid && brightness(bottom) > BLACK ? { mid: dusk(bottom, 0.62), lit: dusk(bottom, 0.96), dark: dusk(bottom, 0.32) } : null);

/** Las piezas de pelo de cada figura suben hasta la coronilla. Debajo de un sombrero o de un gorro terminan escondidas en el ala. */
export const tuck = (d: string, least = 20): string => move(d, (x, y) => [x, Math.max(y, least)]);

/* ---------- La hilera de agujas ---------- */

/** El borde de la ropa: agujas de brújula, todas apuntando para el mismo lado, y entre una y otra las marcas del dial. Cada aguja lleva su mitad
    clara y su mitad en sombra, como la de la marca. */
export function Needles({ curve, count, half, off = 0, marks = 3, lit, dark }: { curve: Curve; count: number; half: number; off?: number; marks?: 1 | 3; lit: string; dark: string }) {
  const [reach, wide] = [half * 1.02, half * 0.46];
  // Apuntan como la de la marca, a la derecha del norte de la cinta
  const [up, side] = [Math.cos(0.6), Math.sin(0.6)];
  const at = (t: number, out: number, across: number) => along(curve, t, off - out * up - across * side, out * side - across * up);
  let [tips, tails, ticks] = ["", "", ""];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    tips += `M${at(t, reach, 0)}L${at(t, 0, wide)}L${at(t, 0, -wide)}Z`;
    tails += `M${at(t, -reach, 0)}L${at(t, 0, -wide)}L${at(t, 0, wide)}Z`;
    for (const [shift, tall] of ([[0, 0.72], [-0.13, 0.36], [0.13, 0.36]] as const).slice(0, marks)) {
      const mark = Math.max(0.012, Math.min(0.988, i / count + shift / count));
      ticks += `M${along(curve, mark, off - half, -0.45)}L${along(curve, mark, off - half, 0.45)}L${along(curve, mark, off - half + 2 * half * tall, 0.45)}L${along(curve, mark, off - half + 2 * half * tall, -0.45)}Z`;
    }
  }
  return (
    <>
      <path d={tails} fill={dark} />
      <path d={tips} fill={lit} />
      <path d={ticks} fill={dark} />
    </>
  );
}

/* ---------- La falda ---------- */

/** Larga hasta la bota, con tablas y con peso. Se arma con la cintura y el ruedo: cada figura le da los suyos. */
export interface SkirtCut {
  waist: readonly [left: number, right: number, y: number];
  hem: readonly [left: number, right: number, y: number];
  /** Cuánto baja el ruedo en el medio. */
  sag: number;
}
const PLEATS = 8;
const hemAt = ({ hem: [left, right, y], sag }: SkirtCut, t: number): Point => [left + (right - left) * t, y + sag * 4 * t * (1 - t)];
const waistAt = ({ waist: [left, right, y] }: SkirtCut, t: number): Point => [left + (right - left) * t, y];
/** Una tabla, de la cintura al ruedo: cae derecha y recién abajo se abre. */
function fall(cut: SkirtCut, from: number, to: number, spread = 0): string {
  const [a, b, c, d] = [waistAt(cut, from), waistAt(cut, to), hemAt(cut, to + spread), hemAt(cut, from)];
  const bend = (top: Point, low: Point) => `${(top[0] + (low[0] - top[0]) * 0.34).toFixed(1)} ${(top[1] + (low[1] - top[1]) * 0.5).toFixed(1)}`;
  const middle = hemAt(cut, (from + to + spread) / 2);
  const sag = `${(2 * middle[0] - (c[0] + d[0]) / 2).toFixed(1)} ${(2 * middle[1] - (c[1] + d[1]) / 2).toFixed(1)}`;
  return `M${a.join(" ")}L${b.join(" ")}Q${bend(b, c)} ${c.map((n) => n.toFixed(1)).join(" ")}Q${sag} ${d.map((n) => n.toFixed(1)).join(" ")}Q${bend(a, d)} ${a.join(" ")}Z`;
}
export const skirtShape = (cut: SkirtCut): string => fall(cut, 0, 1);

/** `rim`: el filo de luz de los costados. `edge`: el del ruedo, liso. */
export function Skirt({ cut, color, rim, edge }: { cut: SkirtCut; color: string; rim: string; edge: string }) {
  const pleats = Array.from({ length: PLEATS }, (_, i) => i / PLEATS);
  const [from, to] = [hemAt(cut, 0), hemAt(cut, 1)];
  const low = `${(from[0] + to[0]) / 2} ${from[1] + cut.sag * 2}`;
  return (
    <>
      <path d={skirtShape(cut)} fill={color} stroke={rim} strokeWidth="3.2" strokeLinejoin="round" />
      <path d={skirtShape(cut)} fill={color} />
      <path d={pleats.map((t) => fall(cut, t + 0.55 / PLEATS, t + 1 / PLEATS, 0.02 / PLEATS)).join("")} fill={dusk(color, 0.52)} />
      <path d={pleats.slice(0, 5).map((t) => fall(cut, t + 0.02, t + 0.24 / PLEATS + 0.02)).join("")} fill={lift(color, 0.26)} />
      <path d={fall(cut, 0.76, 1)} fill={dusk(color, 0.3)} opacity=".45" />
      <path d={`M${from.join(" ")}Q${low} ${to.join(" ")}`} fill="none" stroke={edge} strokeWidth="4.4" />
    </>
  );
}

/* ---------- La cara ---------- */

/** El papel de la cara: el eje en x = 120, la frente en y = 1 y el mentón cerca de 61. Cada figura la apoya en su cuello. */
interface FaceCut {
  /** El contorno: cambian la mandíbula y el mentón. */
  shape: string;
  /** Un ojo, el izquierdo: el otro es su espejo. */
  eye: string;
  lid: string;
  brow: string;
  /** Los labios, y la línea que los cierra. Serios o apenas de costado, nunca abiertos. */
  lips: string;
  line: string;
}
const FACES: readonly FaceCut[] = [
  {
    shape: "M97 22C97 7 106 1 120 1S143 7 143 22C143 34 142 41 138 47 133 55 127 60.5 120 60.5S107 55 102 47C98 41 97 34 97 22Z",
    eye: "M100.5 35.5C104 31.5 111 31 115.5 36 112 40 104 40.5 100.5 35.5Z",
    lid: "M99 35.5C103 30 111 29.5 116.5 36.3 111 32.8 104 33 99 35.5Z",
    brow: "M100 28.5C104 25 110 25 115.5 27.5L115 29.7C110 27.8 105 27.8 100 28.5Z",
    lips: "M112 51.2C115 49.2 118 49 120 50 122 49 126 48.8 129 50 126 54.5 123 56 120 56S114 54.5 112 51.2Z",
    line: "M111.5 51.5C115 51.2 124 52.5 130 48.8 127 52.8 118 53.5 111.5 51.5Z",
  },
  {
    shape: "M97.5 22C97.5 7 107 1 120 1S142.5 7 142.5 22C142.5 36 140 43 136 50 131.5 57.5 126 62 120 62S108.5 57.5 104 50C100 43 97.5 36 97.5 22Z",
    eye: "M101 36.5C103.5 31.5 110 30.5 115.5 35.5 113 40 105 41 101 36.5Z",
    lid: "M99 37.5C101.5 30.5 110 28.5 116.5 35.5 110 32 104 33 99 37.5Z",
    brow: "M99.5 29.5C102 25.5 108 23.5 115.5 26.5L115.2 28.3C108.5 26.3 103.5 27.3 99.5 29.5Z",
    lips: "M111.5 51.5C115 49.8 118 49.5 120 50.2 122 49.5 125 49.8 128.5 51.5 126 55 123 56.2 120 56.2S114 55 111.5 51.5Z",
    line: "M111 51.3C115 52.8 125 52.8 129 51.3 125 54 115 54 111 51.3Z",
  },
  {
    shape: "M97 22C97 7 106 1 120 1S143 7 143 22C143.5 31 143 39 140 45 136 52 130 58 126 60.5 122 62 118 62 114 60.5 110 58 104 52 100 45 97 39 96.5 31 97 22Z",
    eye: "M100.5 36C104.5 32.5 111 32.5 115.5 36.5 111.5 40 104.5 40.2 100.5 36Z",
    lid: "M99 36C103.5 30.5 111.5 31 117 37 111 34 104 34 99 36Z",
    brow: "M99.5 27.5C104 26 110 26.5 116 29L115.2 31.8C110 29.5 105 29 100 30Z",
    lips: "M111 50C114.5 49.3 118 49.3 120 50.2 122 49.3 125.5 49.3 129 51 126 54.8 123 56 120 56S114 54.5 111 50Z",
    line: "M110.5 48.8C115 51.8 124 52 129.5 51 124 54 115 53.5 110.5 48.8Z",
  },
];
/** Con pestañas: la línea que sale del rabillo, la ceja más fina y con arco, y los labios más llenos. Va sobre cualquiera de las tres. */
const LASHED = {
  lash: "M104 32.8C101 33.8 98.3 33 95.4 30.6 96 34.4 98.4 37.2 102 38Z",
  brow: "M99 28.6C101.6 23.6 108.4 22 115.6 26.2L115.4 27.7C108.6 24.6 103 25.4 99 28.6Z",
  lips: "M111.4 51.4C114.6 48.9 118 48.1 120 49.4 122 48.1 125.4 48.9 128.6 51.4 126 55.9 123.2 57.4 120 57.4S114 55.9 111.4 51.4Z",
};
export const faceShape = ({ face }: PersonLook): string => FACES[face % FACES.length]!.shape;
const flip = (d: string): string => move(d, (x, y) => [240 - x, y]);
const both = (d: string): string => d + flip(d);
/** Los párpados van a media altura: mira tranquila, no con sorpresa. */
const lower = (d: string): string => move(d, (x, y) => [x, 37.4 + (y - 37) * 0.74]);

/** La cara mira de frente, seria y tranquila. La luz le entra por la izquierda y del otro lado queda en penumbra, sin borrarse. En las pieles
    más oscuras los planos de luz son más claros: a 115 px los rasgos se siguen viendo, y la piel es la misma. */
export function Face({ look, rim }: { look: PersonLook; rim: string }) {
  const { skin } = look;
  const { shape, eye, lid, line, ...own } = FACES[look.face % FACES.length]!;
  const { brow, lips } = look.lashes ? LASHED : own;
  const extra = Math.max(0, 0.55 - brightness(skin)) * 0.7;
  const [base, lit, dim] = [lift(skin, extra * 0.45), lift(skin, 0.16 + extra), dusk(skin, 0.76)];
  const ink = dusk(skin, 0.16);
  const browColor = isCovered(look) ? (look.under?.color ?? look.brim) : look.hairColor;
  // El color va sobre el suyo: coral en las pieles claras y vino en las oscuras, con la luz justa para que se vea desde lejos
  const mouth = look.lashes ? blend(blend(skin, brightness(skin) > 0.55 ? "#B93A45" : "#BE2F55", 0.62), "#FFD0A0", extra * 0.35) : blend(blend(skin, "#B4473F", 0.42), "#FFD0A0", extra * 0.5);
  return (
    <>
      {look.hair !== "headscarf" && <path d={both("M98 28C92 26 92 41 99 43Z")} fill={dim} />}
      <path d={shape} fill={base} />
      {/* La penumbra, cortada por la nariz y el pómulo */}
      <path d="M126 1.3C137 2.5 143 9 143 22 143 34 142 41 138 47 133 55 127 60.5 120 61L124 55 130 46 127 40 132 30Z" fill={dim} />
      {/* La luz: la frente, el pómulo, el puente de la nariz y el mentón */}
      <path d="M100 22C100 12 106 6 116 4L113 22 102 25ZM100.5 42 113 42.5 107.5 49.5ZM118 27 121.2 27 121.6 42.5 117 43ZM114 57 121 57.5 119 60 115.5 59Z" fill={lit} />
      <path d="M114.5 43C117 45.8 123 45.8 125.5 43L122 47 118 47Z" fill={dusk(skin, 0.5)} />
      <path d={both(lower(eye))} fill="#FFF8EC" />
      <path d="M105.9 36.2A3.4 3 0 1 1 112.7 36.2 3.4 3 0 0 1 105.9 36.2ZM127.3 36.2A3.4 3 0 1 1 134.1 36.2 3.4 3 0 0 1 127.3 36.2Z" fill="#150D10" />
      <path d="M107 34.8 109.2 34.8 109.2 36.8 107 36.8ZM128.4 34.8 130.6 34.8 130.6 36.8 128.4 36.8Z" fill="#FFFFFF" />
      <path d={both(move(lower(lid), (x, y) => [x, y - 2.2]))} fill={dim} />
      <path d={both(lower(lid) + (look.lashes ? lower(LASHED.lash) : ""))} fill={ink} />
      <path d={both(move(brow, (x, y) => [x, y + 0.6]))} fill={browColor ? blend(shade(browColor, 0.55), ink, 0.45) : ink} />
      <path d={lips} fill={mouth} />
      <path d={line} fill={ink} />
      {look.glasses && (
        <>
          <path d="M100.2 36A9 9 0 1 1 118.2 36 9 9 0 0 1 100.2 36ZM121.8 36A9 9 0 1 1 139.8 36 9 9 0 0 1 121.8 36Z" fill={rim} fillOpacity=".08" stroke="#0B0910" strokeWidth="2.8" />
          <path d="M118 34.5Q120 33 122 34.5M100 34 96.5 32M140 34 143.5 32" fill="none" stroke="#0B0910" strokeWidth="2.6" />
          <path d="M102 34.5 106.5 28.6 108.6 28.2 102.6 37ZM123.6 34.5 128.1 28.6 130.2 28.2 124.2 37Z" fill="#FFFFFF" opacity=".32" />
        </>
      )}
    </>
  );
}

/** Los aros, finos y de oro, a la altura del lóbulo. Van después del pelo, y con pañuelo no van. */
export function Hoops({ look }: { look: PersonLook }) {
  if (!look.hoops || look.hair === "headscarf") return null;
  const hoops = both("M95 42.5C88.9 42.5 88.9 53.3 95 53.3S101.1 42.5 95 42.5Z");
  return (
    <>
      <path d={hoops} fill="none" stroke="#120B10" strokeWidth="3.6" opacity=".5" />
      <path d={hoops} fill="none" stroke={GOLD} strokeWidth="1.8" />
      <path d={both("M91.2 45C90 47 90 50 91.2 51.6")} fill="none" stroke="#FFF4CF" strokeWidth="1.4" />
    </>
  );
}

/* ---------- Lo que va en la cabeza ---------- */

/** El pelo a la oreja que asoma debajo de un sombrero o de un gorro, de los dos lados. Está en el papel de la cara. */
export const EAR_HAIR = both("M103 16 91 18C84 28 83 41 86.5 54 90 56.5 94 56.5 97 54L98.5 48 101.5 51C100 42 100 32 104 25Z");
export const EarHair = ({ color, rim }: { color: string; rim: string }) => (
  <>
    <path d={EAR_HAIR} fill={color} stroke={rim} strokeWidth="1.8" strokeLinejoin="round" />
    <path d={EAR_HAIR} fill={color} />
    <path d="M91 20 96 20C91 30 91 42 93 55 90.5 55 88.5 54.5 87.5 53.5 84.5 41 86 29 91 20Z" fill={lift(color, 0.24)} />
  </>
);

/** El sombrero de saó, el de Santa Cruz: palma tejida, ala ancha y una cinta oscura. Está en el papel de la cara. */
const SAO_CROWN = "M97 13C97 1 100 -11 107 -15 112 -18 117 -13.5 120 -13.5S128 -18 133 -15C140 -11 143 1 143 13L120 20Z";
const SAO_BRIM = "M42 15.5C60 11 82 9.5 97 9.5 110 14.5 130 14.5 143 9.5 158 9.5 180 11 198 15.5 180 26 146 29.5 120 29.5S60 26 42 15.5Z";
export const SAO = SAO_CROWN + SAO_BRIM;
export function SaoHat({ color, rim, hair = "#2A1A10" }: { color: string; rim: string; hair?: string }) {
  // El que era azul conserva su color en la cinta: la palma es siempre palma
  const isGold = brightness(color) > 0.5;
  const palm = isGold ? "#EBC578" : PALM;
  const [dark, mesh] = [dusk(palm, 0.52), dusk(palm, 0.66)];
  return (
    <>
      <path d="M97.5 22 142.5 22 142 31.5C132 34 108 34 98 31.5Z" fill="#0A0508" opacity=".38" />
      <path d={both("M97.5 22 95 42 100 38Z")} fill={hair} />
      <path d={SAO_CROWN} fill={palm} />
      <path d="M124 -15C128 -17.5 131 -16 133 -15 140 -11 143 1 143 13L128 18Z" fill={dark} />
      <path d={SAO_BRIM} fill={palm} />
      <path d="M42 15.5C66 21.5 94 24 120 24S174 21.5 198 15.5C180 26 146 29.5 120 29.5S60 26 42 15.5Z" fill={dark} />
      <path d="M56 15.2C82 20.3 158 20.3 184 15.2M72 12.3C92 17.4 148 17.4 168 12.3M99.5 -4C108 -0.5 120 0 126 -0.8" fill="none" stroke={mesh} strokeWidth="1.5" />
      <path d="M97.6 2.5 120 7.5 142.4 2.5 143 10.5C130 15.5 110 15.5 97 10.5Z" fill={isGold ? "#1B1015" : dusk(color, 0.62)} />
      <path d="M97.3 6C97.5 -2 101 -12 107 -15 112 -18 117 -13.5 120 -13.5S128 -18 133 -15C139 -12 142.5 -2 142.7 6 140 -4 137 -10 132 -11.8 128 -13.5 123 -10 120 -10S112 -14 108 -11.8C103 -10 100 -4 97.3 6ZM42 15.5C60 11 82 9.5 97 9.5L98 11.5C82 11.8 62 13 42 15.5ZM198 15.5C180 11 158 9.5 143 9.5L142 11.5C158 11.8 178 13 198 15.5Z" fill={rim} />
    </>
  );
}

/** Una flor de toborochi: cada figura dice dónde va en cada peinado. */
export function Flower({ x, y, r = 6 }: { x: number; y: number; r?: number }) {
  const at = (turn: number, by: number) => `${(x + Math.sin(turn) * r * by).toFixed(1)} ${(y - Math.cos(turn) * r * by).toFixed(1)}`;
  const petals = [0, 1, 2, 3, 4].map((i) => (i * 2 * Math.PI) / 5 + 0.3);
  return (
    <>
      <path d={petals.map((turn) => `M${at(turn, 0)}Q${at(turn - 0.75, 0.85)} ${at(turn - 0.22, 1.1)}L${at(turn, 0.96)}L${at(turn + 0.22, 1.1)}Q${at(turn + 0.75, 0.85)} ${at(turn, 0)}Z`).join("")} fill="#FF9CC6" />
      <path d={petals.map((turn) => `M${at(turn - 0.5, 0.2)}L${at(turn, 0.72)}L${at(turn + 0.5, 0.2)}Z`).join("")} fill="#D4488B" />
      <path d={`M${at(0, 0.3)}L${at(1.57, 0.3)}L${at(3.14, 0.3)}L${at(4.71, 0.3)}Z`} fill="#FFF0BF" />
    </>
  );
}
