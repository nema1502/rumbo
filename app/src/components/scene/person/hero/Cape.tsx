// La capa. Otra de las tres figuras de la credencial encendida: quieta, de frente, con una mano en la cintura y una capa que cae con peso.
// Por el borde le corre una hilera de agujas de brújula con las marcas del dial, que es la marca de Rumbo, y no el tejido de ningún
// lugar. Son planos duros, sin degradés ni filtros.
import type { ReactNode } from "react";
import type { HairStyle, PersonLook } from "../look.ts";
import { EAR_HAIR, EarHair, Face, Flower, GOLD, Hoops, Needles, SAO, SaoHat, Skirt, TIP, blend, dusk, faceShape, groomed, lift, liningOf, seen, skirtShape, spotted, strip, trousersOf, type Curve, type HeroFinish, type HeroProps, type SkirtCut, type Spot } from "./kit.tsx";

/* ---------- Geometría ---------- */

/** Mueve un trazo entero cambiando sus números, sin transform: así el contorno (heroShape) sale en las mismas unidades que el dibujo.
 *  Solo entiende M, L, H, V, C, S, Q y Z en mayúscula, que es todo lo que se usa acá. */
function remap(d: string, x: (value: number) => number, y: (value: number) => number): string {
  let command = "", at = 0;
  return d.replace(/[A-Z]|-?\d*\.?\d+/g, (token) => {
    if (/[A-Z]/.test(token)) { command = token; at = 0; return token; }
    const vertical = command === "V" || (command !== "H" && at++ % 2 === 1);
    return ` ${+(vertical ? y(+token) : x(+token)).toFixed(1)}`;
  });
}
/** El otro lado: espejo sobre el eje del cuerpo, x = 120. */
const flip = (d: string) => remap(d, (x) => 240 - x, (y) => y);
const both = (d: string) => d + flip(d);

/** Un círculo como trazo, para que también lo entienda remap. */
function disc(x: number, y: number, r: number): string {
  const k = r * 0.552;
  return `M${x} ${y - r}C${x + k} ${y - r} ${x + r} ${y - k} ${x + r} ${y}C${x + r} ${y + k} ${x + k} ${y + r} ${x} ${y + r}C${x - k} ${y + r} ${x - r} ${y + k} ${x - r} ${y}C${x - r} ${y - k} ${x - k} ${y - r} ${x} ${y - r}Z`;
}

/* ---------- Los tres acabados ---------- */

interface Cloth { cape: string; fold: string; foldBy: number; lit: string; litBy: number; suit: string; suitLit: string; legLit?: string; lining: string; glow: string; glowBy: number; gold: string; goldLit: string; goldDark: string; band: string; rim: string; rimLow: string; dress: number }
const FINISH: Record<HeroFinish, Cloth> = {
  black: { cape: "#120F17", fold: "#000000", foldBy: 0.6, lit: "#37303F", litBy: 1, suit: "#17141C", suitLit: "#332D3B", lining: "#0B0509", glow: "var(--sky-2)", glowBy: 0.5, gold: GOLD, goldLit: "#FFF0BF", goldDark: "#9A5F12", band: "#1A1006", rim: "var(--sky-4)", rimLow: "var(--sky-3)", dress: 0.62 },
  color: { cape: "var(--event)", fold: "#2A0710", foldBy: 0.34, lit: "var(--event-light)", litBy: 0.75, suit: "#15131B", suitLit: "#35303E", lining: "#170A12", glow: "var(--event)", glowBy: 0.2, gold: GOLD, goldLit: "#FFF0BF", goldDark: "#9A5F12", band: "#1C0F14", rim: "#FFF3DF", rimLow: "var(--sky-4)", dress: 0.7 },
  chrome: { cape: "#EEF0F6", fold: "#7C8BAA", foldBy: 0.62, lit: "#FFFFFF", litBy: 1, suit: "#303B54", suitLit: "#8694B1", lining: "#1B2338", glow: "#7487AE", glowBy: 0.28, gold: "#DCE3EF", goldLit: "#FFFFFF", goldDark: "#5B6883", band: "#2A3550", rim: "#FFFFFF", rimLow: "#C9D5EC", dress: 0.85 },
};

/** La tela de cada quien. Con la ropa que eligió, la capa va forrada de su color, y las piernas del de abajo. */
function clothOf(look: PersonLook, finish: HeroFinish): Cloth {
  const [cloth, lining, trousers] = [FINISH[finish], liningOf(look), trousersOf(look)];
  return { ...cloth, ...(lining && { lining: lining.dark, glow: lining.mid, glowBy: 0.82, dress: 0.92 }), ...(trousers && { legLit: trousers.lit }) };
}

/* ---------- La capa y el cuerpo ---------- */

/** Lo de atrás de la capa. El codo la empuja hacia afuera y de ahí se va con el viento: entre las piernas queda aire, que es lo que
 *  hace que en chiquito se lean dos piernas largas y no una carpa. */
const CAPE_BACK = "M120 78 186 80 198 98 222 138 218 176 228 212 258 254Q180 274 146 168L96 160 88 120Z";
/** El lado que cubre el brazo: cae derecho, con peso, y el borde corta en diagonal para que se vean las piernas. */
const CAPE_FRONT = "M120 76 92 72 54 79 43 94 36 142 28 208 2 286Q70 270 96 198Q88 112 120 84Z";
/** La vuelta sobre el otro hombro, echada para atrás. */
const CAPE_SHOULDER = "M112 76 148 72 186 79 197 94 199 105 178 107 156 98 118 88Z";
/** El cuello alto, que enmarca la cara. */
const COLLAR = "M120 90 82 82 81 71 89 66 102 71 112 76 120 79Z";
const FRONT_EDGE: Curve = [[120, 84], [88, 112], [96, 198]];
const HEM: Curve = [[96, 198], [73, 262], [10, 283.6]];
const SHOULDER_EDGE: Curve = [[117, 84], [152, 90], [197, 101]];
const BACK_HEM: Curve = [[146, 168], [177, 268], [248, 257]];

const TORSO = "M88 76H154L160 100 149 142 150 166 120 172 91 166 93 142 84 100Z";
const LEG = "M92 156H121L117 188 105 246 98 314H76L80 248 84 200Z";
const BOOT = "M76 250 105 246 98 304 102 326H56C57 318 66 314 73 306Z";
/** La mano en la cintura. El codo sale lejos: es lo que hace que la silueta sea de alguien. */
const ARM = "M156 84C174 80 188 90 194 106L220 140 215 152 167 165 157 148 186 137 166 114Z";
const HAND = "M168 143 157 143 147 148 140 156 143 164 150 168 160 167 171 159Z";
/** La falda larga: por debajo salen las botas. */
const SKIRT: SkirtCut = { waist: [92, 149, 150], hem: [50, 188, 298], sag: 6 };

/* ---------- La cabeza ---------- */

const NECK = "M108 46H132V70L124 82H116L108 70Z";
/** El contorno de cada peinado o sombrero. */
const HAIR: Record<HairStyle, string> = {
  short: "M95 34 91 17 94 5 92 -3 104 -4 111 -13 122 -11 135 -16 140 -6 149 -2 147 7 150 17 145 34 142 21 134 14 127 19 117 13 106 20 99 18Z",
  curls: "M92 40C82 40 78 30 83 24 74 20 74 8 82 4 80 -6 90 -13 98 -10 104 -18 116 -18 121 -13 128 -19 140 -17 143 -10 152 -12 161 -5 158 4 167 9 166 20 157 24 162 31 158 40 148 40L145 25 138 19 130 22 122 17 113 21 104 18 97 24Z",
  long: "M94 28C88 4 100 -9 120 -9S152 4 146 28L152 58 168 88 186 104 168 104 176 118 150 108 138 88H104L100 122 90 108 78 118 86 72Z",
  bun: "M95 36C89 12 97 1 112 -3 106 -9 110 -21 120 -21S134 -9 128 -3C143 1 151 12 145 36L141 20C134 12 128 10 120 10S106 12 99 20Z",
  braids: "M95 36C88 8 100 -7 120 -7S152 8 145 36L141 26 132 16 120 9 108 16 99 26Z",
  hat: SAO,
  headscarf: "M120 -8C142 -8 151 8 149 32L152 56 166 88 146 88 120 98 94 88 74 88 88 56 91 32C89 8 98 -8 120 -8Z",
  chullo: "M94 30C92 8 103 -3 116 -9H124C137 -3 148 8 146 30L142 29 120 21 98 29Z",
};
/** Una trenza: gajos que se cruzan, uno de cada lado, sobre el pecho. */
const LINKS = [48, 62, 76, 90, 104] as const;
const BRAID = "M89 44 100 46 102 60 100 66 102 76 99 82 101 92 98 98 99 110H87L87 108 85 100 87 92 85 82 87 74 85 64 87 58Z";
const BRAID_TAIL = "M87.5 115H98.5L98 125 92 135 87 125Z";
const FLAP = "M93.5 26 101.5 30 102.5 48 96 71 88.5 56Z";
const CORD = "M94.5 62H97.5L97 84 100 96H91L94 84Z";
const POMPOM = disc(120, -13, 6.5);
const NAPE = "M95 28H145L154 41 153 56 141 78 120 88 99 78 87 56 86 41Z";
/** Lo que cada peinado agrega a los costados de la cabeza. */
const SIDES: Partial<Record<HairStyle, string>> = { braids: NAPE + both(BRAID + BRAID_TAIL), chullo: both(FLAP + CORD) + POMPOM };

/** Con sombrero o con gorro el pelo cae suelto: atrás de los hombros, y con un mechón adelante de cada lado. El viento se lleva una punta. */
const MANE = "M96 20 144 20C150 34 149 48 156 60 163 74 178 84 200 85 190 96 176 99 166 96 170 106 180 112 192 113 174 124 154 119 143 108L138 88H102L100 128C91 122 87 112 87 102L78 126C68 110 68 90 77 73 86 56 88 36 96 20Z";
const MANE_LOCKS = "M98 24C90 40 93 54 88 68 82 84 83 102 92 118 99 106 102 92 99 78 96 62 98 46 102 36ZM142 24C150 40 147 54 151 68 155 82 154 96 147 108 141 98 139 86 141 74 143 60 142 46 138 36Z";
/** Lo que asoma de cada corte, para el contorno. */
const UNDER = { ear: EAR_HAIR, long: MANE + MANE_LOCKS, braids: NAPE + both(BRAID + BRAID_TAIL) };
const FLOWERS: Partial<Record<HairStyle, readonly [x: number, y: number]>> = { long: [98, 17], braids: [98, 17], bun: [106, -3], curls: [90, 22], short: [97, 15], hat: [100, 8], chullo: [97, 20] };

/** La cabeza se dibuja en su papel y se apoya acá: metida en el cuello, que es lo que da peso a los hombros. Sentada mide lo mismo que parada. */
const HEAD_AT: Spot = { k: 1.04, x: -4.8, y: 1.8 };
const SEATED_HEAD_AT: Spot = { k: 0.97, x: 3.6, y: 6 };
const headAt = ({ wheelchair }: PersonLook): Spot => (wheelchair ? SEATED_HEAD_AT : HEAD_AT);

/* ---------- En silla de ruedas ---------- */

// El mismo cuerpo, apenas más cerca: baja hasta el asiento, y la capa se abre detrás de las dos ruedas.
const SEAT: Spot = { k: 1.08, x: -9.6, y: 53 };
/** Los trazos del cuerpo tienen líneas de un solo número (H y V): se mueven con remap. */
const seat = (d: string) => remap(d, (x) => x * SEAT.k + SEAT.x, (y) => y * SEAT.k + SEAT.y);
const SEAT_BACK = "M66 128 174 126 200 148 226 192 232 236 256 296Q189 306 148 279H92Q50 307 -14 302L6 238 16 190 42 150Z";
const SEAT_BACK_HEMS: readonly Curve[] = [[[92, 280], [50, 307], [-5, 301.5]], [[148, 280], [188, 306], [247, 296.8]]];
const SEAT_FRONT = "M120 76 92 72 54 79 43 94 36 136 18 174Q64 194 98 160Q90 112 120 84Z";
const SEAT_EDGE: Curve = [[120, 84], [90, 112], [98, 160]];
const SEAT_HEM: Curve = [[98, 160], [68, 191], [27, 177]];
const WHEEL = "M52 206C67 206 69 232 65 264S48 326 33 326 13 300 17 264 35 206 52 206Z";
/** Los aros de adentro de la rueda, achicados hacia su eje. */
const ring = (by: number) => remap(WHEEL, (x) => 41 + (x - 41) * by, (y) => 266 + (y - 266) * by);
const THIGHS = "M84 224H156L168 240 164 262 146 272H124L120 254 116 272H94L76 262 72 240Z";
const SHIN = "M82 262 116 264 112 302 119 318H72L83 300Z";
/** La sombra entre las dos botas: sin ella, por ahí se cuela la luz de atrás. */
const BETWEEN = "M108 262H132V318H108Z";

/** Todo lo que se ve de la persona, en trazos sueltos: rellenos juntos dan la silueta entera. */
export function capeShape(look: PersonLook): string[] {
  const { k, x, y } = headAt(look);
  const head = [faceShape(look), HAIR[look.hair], SIDES[look.hair] ?? "", look.under ? UNDER[look.under.cut] : ""].map((d) => remap(d, (px) => px * k + x, (py) => py * k + y));
  if (look.wheelchair) return [SEAT_BACK, both(WHEEL), THIGHS, both(SHIN), BETWEEN, ...[NECK, TORSO, SEAT_FRONT, ARM, CAPE_SHOULDER, both(COLLAR), ...head].map(seat)];
  return [CAPE_BACK, CAPE_FRONT, CAPE_SHOULDER, both(COLLAR), NECK, TORSO, ARM, ...head, both(BOOT), look.skirt ? skirtShape(SKIRT) : both(LEG)];
}
/* ---------- El dibujo ---------- */

type Piece = { d: string; fill: string; by?: number };
const P = ({ d, fill, by }: Piece) => <path d={d} fill={fill} opacity={by} />;

/** El borde de la capa: la cinta oscura entre dos filos de oro, y adentro la hilera de agujas. `off` la corre hacia adentro de la tela. */
function Band({ curve, count, off, half = 7.4, c }: { curve: Curve; count: number; off: number; half?: number; c: Cloth }) {
  const shifted = shift(curve, off);
  return (
    <>
      <P d={strip(shifted, half)} fill={c.gold} />
      <P d={strip(shifted, half - 1.5)} fill={c.band} />
      <Needles curve={shifted} count={count} half={half - 2} lit={c.goldLit} dark={c.gold} />
    </>
  );
}
/** Corre una curva hacia un costado, moviendo sus tres puntos. */
function shift([a, b, c]: Curve, off: number): Curve {
  const normal = (from: Curve[0], to: Curve[0]): Curve[0] => { const x = to[0] - from[0], y = to[1] - from[1], size = Math.hypot(x, y) || 1; return [(-y / size) * off, (x / size) * off]; };
  const [n, m, o] = [normal(a, b), normal(a, c), normal(b, c)];
  return [[a[0] + n[0], a[1] + n[1]], [b[0] + m[0] * 1.15, b[1] + m[1] * 1.15], [c[0] + o[0], c[1] + o[1]]];
}

/** Las piernas: planos largos, con el filo de luz a los dos lados porque la luz viene de atrás. */
const Legs = ({ c }: { c: Cloth }) => (
  <>
    <P d={both(LEG)} fill={c.suit} />
    <P d={both("M112 158H120L112 200 101 246 96 246 105 200Z")} fill={c.legLit ?? c.suitLit} />
    <P d={both(BOOT)} fill={c.suit} />
    <P d={both("M80 253 90 252 84 300 80 312 70 322 76 306Z")} fill={c.suitLit} />
    <P d={both("M75 249 106 245 105 250 75.6 254Z")} fill={c.gold} />
    <P d={both("M76 254 73 306C66 314 57 318 56 326H59C62 319 70 315 76 307L81 256ZM85 190 80 248 82 248 87 210ZM104.5 252 98 304 102 326 96.5 304Z")} fill={c.rimLow} />
  </>
);

/** La punta de la faja cuelga entre las piernas, así que nunca puede ser del color de una piel: los tonos cálidos de lo que lleva puesto
 *  pasan acá a vino, verde o azul. Los demás quedan como son. */
const SASH: Readonly<Record<string, string>> = { "#F4A48C": "#A0305F", "#C9543A": "#B0203F", "#F5C451": "#5F8A2E", "#D9A441": "#3F8F4F", "#F7F2E8": "#5B78A8" };

/** El torso: un saco cruzado oscuro y la faja, del color de lo que lleva puesto siempre. */
const Torso = ({ look, c }: { look: PersonLook; c: Cloth }) => {
  const sash = seen(SASH[look.top] ?? look.top, 0.3);
  return (
    <>
      <P d={TORSO} fill={c.suit} />
      <P d="M124 82 142 88 146 118 142 140 128 140Z" fill={c.suitLit} />
      <P d="M124 82 130 84 134 140H124Z" fill={c.fold} by={0.45} />
      <P d="M92 138H149.5L150 153 120 157 91 153Z" fill={dusk(sash, c.dress)} />
      <P d="M118 138H149.5L150 153 124 156.5Z" fill={dusk(sash, c.dress * 0.62)} />
      <P d="M124 154 136 153 140 186 132 190Z" fill={dusk(sash, c.dress * 0.8)} />
    </>
  );
};

/** El brazo que empuja la capa y la mano en la cintura. */
const Arm = ({ look, c }: { look: PersonLook; c: Cloth }) => (
  <>
    <P d={ARM} fill={c.suit} />
    <P d="M168 92C179 92 187 98 192 110L213 140 190 132 172 114Z" fill={c.suitLit} />
    <P d={HAND} fill={lift(look.skin, 0.06)} />
    <P d="M171 159 160 167 150 168 143 164 151 162 163 156ZM141.5 156.5 151 153 152 154.5 142 159Z" fill={dusk(look.skin, 0.58)} />
    <P d="M157 147 163 144 173 161 166 164.5Z" fill={c.gold} />
    <P d="M192 102 220 140 215 152 212 141 187 107Z" fill={c.rimLow} />
  </>
);

/** Su credencial. Es lo único que brilla de cerca: la aguja de la marca, encendida. */
const Badge = ({ c }: { c: Cloth }) => (
  <>
    <P d="M104 78 109 77 123 100 137 77 142 78 126 104H120Z" fill="var(--event)" />
    <P d="M110 101H136L139 104V133L136 136H110L107 133V104Z" fill={c.goldDark} />
    <P d="M110 99H136L139 102V131L136 134H110L107 131V102Z" fill={c.gold} />
    <P d="M110 99H130L112 134H110L107 131V102Z" fill={c.goldLit} />
    <P d={disc(123, 116.5, 11.5)} fill="#0E0B12" />
    <P d="M129.5 107.2 126.3 119 119.7 114Z" fill={TIP} />
    <P d="M116.5 125.8 119.7 114 126.3 119Z" fill="#FFF8EC" />
  </>
);

/** El lado de la capa que cubre: pliegues largos, cortados con cuchillo, y la luz solo en el filo. */
const CapeFront = ({ c, seated }: { c: Cloth; seated: boolean }) => (
  <>
    <P d={seated ? SEAT_FRONT : CAPE_FRONT} fill={c.cape} />
    {seated ? (
      <>
        <P d="M68 84 76 118 62 182 42 180 57 120ZM96 82 88 118 88 168 78 174 82 116Z" fill={c.fold} by={c.foldBy} />
        <P d="M52 91 62 95 48 134 32 177 25 176 41 136Z" fill={c.lit} by={c.litBy} />
      </>
    ) : (
      <>
        <P d="M70 84 78 130 52 256 30 276 54 150ZM98 82 88 126 90 206 74 240 82 130Z" fill={c.fold} by={c.foldBy} />
        <P d="M52 91 62 95 52 142 43 210 18 279 8 282 33 208 41 142Z" fill={c.lit} by={c.litBy} />
        <P d="M80 88 90 86 80 124 76 170 78 128Z" fill={c.lit} by={c.litBy} />
      </>
    )}
    <Band curve={seated ? SEAT_HEM : HEM} count={seated ? 4 : 6} off={7.4} c={c} />
    <P d={seated ? "M18 174 28 177.7 32 162 23.5 162.5Z" : "M2 286 11.5 283.6 6.5 268.5Z"} fill={c.gold} />
    <Band curve={seated ? SEAT_EDGE : FRONT_EDGE} count={seated ? 4 : 6} off={7.4} c={c} />
    <P d={seated ? "M91 150 101 161.5 91 173 81 161.5Z" : "M89 188 99 199.5 89 211 79 199.5Z"} fill={c.gold} />
    <P d={seated ? "M91 156 96 161.5 91 167 86 161.5Z" : "M89 194 94 199.5 89 205 84 199.5Z"} fill={c.band} />
    <P d={seated ? "M43 94 36 136 18 174 25.5 175 41 137 48.5 98Z" : "M43 94 36 142 28 208 2 286 9 282 32.5 209 41 143 48.5 98Z"} fill={c.rimLow} />
    <P d="M110 75 92 72 54 79 43 94 38 126 49 98 58 85.5 92 78.5 110 80Z" fill={c.rim} />
  </>
);

const CapeShoulder = ({ c }: { c: Cloth }) => (
  <>
    <P d={CAPE_SHOULDER} fill={c.cape} />
    <P d="M150 78 176 83 188 95 190 101 166 93Z" fill={c.lit} by={c.litBy} />
    <Band curve={SHOULDER_EDGE} count={4} off={0} half={6} c={c} />
    <P d="M130 75 148 72 186 79 197 94 200 107 191 97 182 85.5 148 78.5 130 80Z" fill={c.rim} />
  </>
);

const Collar = ({ c }: { c: Cloth }) => (
  <>
    <P d={both(COLLAR)} fill={c.lining} />
    <P d={both(COLLAR)} fill={c.glow} by={c.glowBy * 0.7} />
    <P d={both("M81 80 80 63 86 57 100 66 99.5 69 87 61.5 84 65 85 80Z")} fill={c.rim} />
  </>
);

/** Lo que cae atrás de la cabeza y por encima de la capa. */
function HairBehind({ look: { hair, hairColor, under }, c }: { look: PersonLook; c: Cloth }) {
  if (under?.cut === "long") return (
    <>
      <P d={MANE} fill={dusk(under.color, 0.6)} />
      <P d="M148 50C156 74 172 92 198 86 182 90 168 86 160 78 162 96 172 108 190 113 166 116 150 96 148 50ZM86 58C80 76 76 94 79 116 86 104 84 78 86 58Z" fill={lift(under.color, 0.18)} />
      <P d="M94 24C88 40 86 56 77 73 68 90 68 110 78 126L80 121C73 108 73 92 81 75 89 58 91 42 96 28ZM146 25C150 36 149 48 156 60 163 74 178 84 200 85L195 89C176 88 162 78 153 62 147 50 148 38 144 28ZM166 96C170 106 180 112 192 113L186 116C174 114 164 106 161 95Z" fill={c.rimLow} />
    </>
  );
  // La nuca: sin ella, entre el cuello y las trenzas pasa el resplandor y parece una barba blanca
  if (hair === "braids" || under?.cut === "braids") return <P d={NAPE} fill={dusk(under?.color ?? hairColor, 0.5)} />;
  if (hair === "headscarf") return <P d={HAIR.headscarf} fill={dusk(hairColor, 0.5)} />;
  if (hair !== "long") return null;
  return (
    <>
      <P d={HAIR.long} fill={dusk(hairColor, 0.66)} />
      <P d="M92 40 97 60 94 96 90 108 88 92ZM144 44 150 66 160 88 150 84 144 70Z" fill={lift(hairColor, 0.16)} />
      <P d="M94 28 86 72 78 118 83 113 90 73 96 34ZM146 28 152 58 168 88 186 104 176 101 164 91 149 62Z" fill={c.rimLow} />
    </>
  );
}

/** Las dos trenzas, sobre el pecho. */
const Braids = ({ color, c }: { color: string; c: Cloth }) => (
  <>
    <P d={BRAID} fill={lift(color, 0.16)} />
    <P d={flip(BRAID)} fill={dusk(color, 0.95)} />
    <P d={both(LINKS.map((y, i) => (i % 2 ? `M85 ${y + 3}L100 ${y - 7} 101 ${y - 2} 87 ${y + 9}Z` : `M102 ${y + 1}L87 ${y - 7} 86 ${y - 1} 100 ${y + 7}Z`)).join(""))} fill={dusk(color, 0.55)} />
    <P d={both("M89 44 87 58 85 64 87 74 85 82 87 92 85 100 87 110 89 110 87.5 100 89 92 87.5 82 89 74 87.5 65 89.5 58Z")} fill={c.rimLow} />
    <P d={both(BRAID_TAIL)} fill={dusk(color, 0.95)} />
    <P d={both("M86 109H99.5V116H86Z")} fill={c.gold} />
  </>
);
/** El pelo que asoma debajo del sombrero o del gorro. */
function Under({ look: { under }, c }: { look: PersonLook; c: Cloth }) {
  if (!under) return null;
  const { cut, color } = under;
  if (cut === "ear") return <EarHair color={color} rim={c.rimLow} />;
  if (cut === "braids") return <><P d={both("M100 20 94 22C91 32 90 40 91 50L98 52 99 38Z")} fill={dusk(color, 0.8)} /><Braids color={color} c={c} /></>;
  return (
    <>
      <P d={MANE_LOCKS} fill={color} />
      <P d="M96 32C92 46 95 56 91 70 86 84 87 98 91 110 91 98 96 88 94 76 92 62 94 48 97 38ZM145 34C149 48 145 58 149 70 152 82 151 92 148 100 148 90 145 82 146 72 147 60 144 48 143 40Z" fill={lift(color, 0.24)} />
      <P d="M93 32C90 44 92 56 88 68 82 84 83 102 92 118L93 113C86 101 86 86 91 70 95 57 92 46 95 33Z" fill={c.rimLow} />
    </>
  );
}

/** El peinado o el sombrero de siempre, tallado en planos: el lado oscuro, un plano que toma la luz de la hora y el filo de arriba. */
function Hair({ look: { hair, hairColor, under, brim }, c }: { look: PersonLook; c: Cloth }): ReactNode {
  const dark = dusk(hairColor, 0.55), mid = dusk(hairColor, 0.95);
  const top = "M95 24C92 4 103 -7 120 -7S148 4 145 24C144.5 7 137 -3.8 120 -3.8S95.5 7 95 24Z";
  switch (hair) {
    case "short": return (
      <>
        <P d={HAIR.short} fill={mid} />
        <P d="M124 -11 135 -16 140 -6 149 -2 147 7 150 17 145 34 142 21 134 14 139 4Z" fill={dark} />
        <P d="M97 14 99 3 113 -6 106 5 108 16ZM115 8 124 -4 122 10Z" fill={c.rimLow} by={0.42} />
        <P d="M95 34 91 17 94 5 92 -3 104 -4 111 -13 122 -11 135 -16 140 -6 149 -2 147 7 150 17 148 24 146.5 16 143 7 144 1 136 -3 133 -11 122 -7.5 113 -9 106 -0.5 97 0.5 98 6 94.5 17Z" fill={c.rim} />
      </>
    );
    case "curls": return (
      <>
        <P d={HAIR.curls} fill={mid} />
        <P d="M143 -10C152 -12 161 -5 158 4 167 9 166 20 157 24 162 31 158 40 148 40L145 25 138 19 130 22C140 14 146 4 143 -10Z" fill={dark} />
        <P d="M86 14C86 7 92 2 99 4 94 6 91 10 91 16ZM98 -1C100 -8 108 -11 114 -7 108 -6 104 -3 103 2ZM121 -3C125 -9 133 -10 138 -5 132 -5 127 -3 125 1ZM107 13C108 7 114 4 120 7 115 8 112 11 111 15ZM86 32C85 27 88 23 93 23 90 26 90 30 90 34Z" fill={blend(hairColor, "#FFE3C4", 0.22)} />
        <P d="M83 24C74 20 74 8 82 4 80 -6 90 -13 98 -10 104 -18 116 -18 121 -13 128 -19 140 -17 143 -10 152 -12 161 -5 158 4 167 9 166 20 157 24 162 14 160 9 154 6 155 -3 150 -7 141 -5 137 -13 128 -14 121 -8 115 -14 105 -13 100 -5 91 -7 84 -2 87 7 78 10 77 17 83 24Z" fill={c.rim} />
      </>
    );
    case "long": return (
      <>
        <P d="M120 -9C100 -9 90 2 94 28L93 56 98 46 100 26 108 14 120 6 132 14 140 26 142 46 147 56 146 28C150 2 140 -9 120 -9Z" fill={mid} />
        <P d="M120 -9C140 -9 150 2 146 28L147 56 142 46 140 26 132 14 120 6Z" fill={dark} />
        <P d="M98 22 102 8 116 -3 108 9Z" fill={c.rimLow} by={0.45} />
        <P d="M94 30C88 4 100 -9 120 -9S152 4 146 30C148.5 6 138 -5.8 120 -5.8S91.5 6 94 30Z" fill={c.rim} />
      </>
    );
    case "bun": return (
      <>
        <P d={disc(120, -11, 10)} fill={mid} />
        <P d="M124 -20.5C130 -18 132 -10 128 -4H114C122 -6 126 -13 124 -20.5Z" fill={dark} />
        <P d="M95 36C89 12 98 -3 120 -3S151 12 145 36L141 22C135 15 128 13 120 13S105 15 99 22Z" fill={mid} />
        <P d="M124 -3C142 -1 151 12 145 36L141 22C136 16 131 14 126 13.3Z" fill={dark} />
        <P d="M99 15 106 4 119 0 110 9Z" fill={c.rimLow} by={0.45} />
        <P d="M110 -9C109 -15 113 -21 120 -21S131 -15 130 -9C128 -14 125 -17 120 -17S112 -14 110 -9ZM95 34C90 12 98 -1 111 -2.5L108 1.5C99 4 95 14 95 34ZM145 34C150 12 142 -1 129 -2.5L132 1.5C141 4 145 14 145 34Z" fill={c.rim} />
      </>
    );
    case "braids": return (
      <>
        <Braids color={hairColor} c={c} />
        <P d={HAIR.braids} fill={mid} />
        <P d="M120 -7C140 -7 152 8 145 36L141 26 132 16 120 9Z" fill={dark} />
        <P d="M99 21 104 8 117 -1 109 12Z" fill={c.rimLow} by={0.45} />
        <P d={top} fill={c.rim} />
      </>
    );
    case "hat": return <SaoHat color={hairColor} rim={c.rim} hair={under?.color ?? brim} />;
    case "headscarf": return (
      <>
        <path d={HAIR.headscarf + "M120 8C106 8 98 18 98 32 98 48 108 59 120 61 132 59 142 48 142 32 142 18 134 8 120 8Z"} fillRule="evenodd" fill={mid} />
        <P d="M126 -8C143 -6 151 10 149 32L152 56 166 88 146 88 120 98 134 78 141 50 142 32C142 18 136 11 129 9.5 134 4 132 -3 126 -8Z" fill={dark} />
        <P d="M99 44 108 58 120 61 132 58 118 74 98 86 86 86 104 70Z" fill={dusk(hairColor, 0.72)} />
        {/* La luz es de la misma tela: con la del cielo encima, los pliegues se leían como piel */}
        <P d="M94 27C94 12 102 0 116 -2L106 7C99 12 96 20 95.5 33ZM93 56 98 53 105 62 92 80 80 86Z" fill={blend(hairColor, "#FFFFFF", 0.13)} />
        <P d="M74 88 88 56 91 32C89 8 98 -8 120 -8S151 8 149 32L152 56 166 88 149.5 58 146.3 32C148 10 139 -4.8 120 -4.8S92 10 93.7 32L90.5 58Z" fill={c.rim} />
      </>
    );
    case "chullo": return (
      <>
        <P d={both(CORD)} fill={c.gold} />
        <P d={FLAP} fill={mid} />
        <P d={flip(FLAP)} fill={dark} />
        <P d={HAIR.chullo} fill={mid} />
        <P d="M122 -9H124C137 -3 148 8 146 30L142 29 126 23C132 12 130 0 122 -9Z" fill={dark} />
        <P d={strip([[95, 24], [120, 14], [145, 24]], 2.6)} fill={c.gold} />
        <P d={strip([[98, 14], [120, 5], [142, 14]], 1.4)} fill={c.gold} />
        <P d={POMPOM} fill={c.gold} />
        <P d="M94 26C92 8 103 -3 115 -8L117 -5C105 0 97 9 96.5 24ZM146 26C148 8 137 -3 125 -8L123 -5C135 0 143 9 143.5 24ZM93.5 27 88.5 56 96 71 92 56 95.5 30ZM146.5 27 151.5 56 144 71 148 56 144.5 30Z" fill={c.rim} />
      </>
    );
  }
}

/** La silla: dos ruedas grandes con su aro de oro. Con la capa abierta atrás, es un trono. */
const Wheels = ({ c }: { c: Cloth }) => (
  <>
    <P d={both(WHEEL)} fill={c.suit} />
    <P d={both(ring(0.86))} fill={c.gold} />
    <P d={both(ring(0.76))} fill={c.lining} />
    <path d={both("M52 218 34 314M23 268 62 263M61 236 25 300M38 226 48 306")} fill="none" stroke={c.goldDark} strokeWidth="1.8" />
    <P d={both(ring(0.2))} fill={c.gold} />
    <P d={both("M52 206C35 206 21 230 17 264S18 326 33 326C23 320 19 296 22 264S39 210 52 206Z")} fill={c.rimLow} />
  </>
);
const SeatedLegs = ({ c }: { c: Cloth }) => (
  <>
    <P d={both("M74 312H119V320H72Z")} fill={c.goldDark} />
    <P d={BETWEEN} fill={dusk(c.suit, 0.45)} />
    <P d={both(SHIN)} fill={c.suit} />
    <P d={both("M99 266 111 266 106 302 94 314 98 300Z")} fill={c.suitLit} />
    <P d={THIGHS} fill={c.suit} />
    <P d={both("M78 240 90 230 113 231 115 250 98 262 82 256Z")} fill={c.legLit ?? c.suitLit} />
    <P d={both("M90 230 113 231 115 250 104 240Z")} fill={c.suit} by={0.6} />
    <P d={both("M83 273 115 275 114 281 83.5 279Z")} fill={c.gold} />
    <P d={both("M76 232 72 240 76 262 84 268 83 300 72 318H77L87 301 88 266 80.5 259 76.5 241 80 232Z")} fill={c.rimLow} />
  </>
);

/** Lo que va de la cintura para arriba, por delante de las piernas. */
const Upper = ({ look, c }: { look: PersonLook; c: Cloth }) => {
  const onNeck = spotted(headAt(look));
  const flower = look.flower && FLOWERS[look.hair];
  return (
    <>
      <Arm look={look} c={c} />
      <CapeShoulder c={c} />
      <CapeFront c={c} seated={look.wheelchair} />
      <Collar c={c} />
      <g transform={onNeck}><HairBehind look={look} c={c} /></g>
      <P d={NECK} fill={dusk(look.skin, 0.55)} />
      <Badge c={c} />
      <g transform={onNeck}>
        <Face look={look} rim={c.rimLow} />
        <Under look={look} c={c} />
        <Hair look={look} c={c} />
        <Hoops look={look} />
        {flower && <Flower x={flower[0]} y={flower[1]} r={9} />}
      </g>
    </>
  );
};

export function Cape({ look: person, finish }: HeroProps): ReactNode {
  const look = groomed(person);
  const c = clothOf(look, finish);
  if (look.wheelchair) return (
    <>
      <g className="hero-wind">
        <P d={SEAT_BACK} fill={c.lining} />
        <P d={SEAT_BACK} fill={c.glow} by={c.glowBy} />
        <P d="M44 160 34 200 40 296 14 296 22 210ZM196 158 214 208 236 288 206 296 208 214Z" fill={c.lining} by={0.75} />
        <Band curve={SEAT_BACK_HEMS[0]!} count={5} off={7.4} c={c} />
        <Band curve={SEAT_BACK_HEMS[1]!} count={5} off={-7.4} c={c} />
        <P d="M16 190 6 238 -14 302 -4 301.5 -2 287 11 239 20 192ZM226 192 232 236 256 296 246 297.5 245 283 227.5 237 222 194Z" fill={c.rimLow} />
      </g>
      <Wheels c={c} />
      <g transform={spotted(SEAT)}><Torso look={look} c={c} /></g>
      <SeatedLegs c={c} />
      <g className="hero-breath"><g transform={spotted(SEAT)}><Upper look={look} c={c} /></g></g>
    </>
  );
  return (
    <>
      <g className="hero-wind">
        <P d={CAPE_BACK} fill={c.lining} />
        <P d={CAPE_BACK} fill={c.glow} by={c.glowBy} />
        <P d="M186 120 202 160 204 206 240 250 218 250 192 206 182 160ZM160 150 174 178 184 216 200 246 176 222 156 180Z" fill={c.lining} by={0.75} />
        <Band curve={BACK_HEM} count={7} off={-7.4} c={c} />
        <P d="M258 254 247 257.5 245.5 241.5 249 241.5Z" fill={c.gold} />
        <P d="M221 138H222L218 176 228 212 258 254 250 247 223.5 213 213 176 215 150Z" fill={c.rimLow} />
      </g>
      <Legs c={c} />
      <Torso look={look} c={c} />
      {look.skirt && <Skirt cut={SKIRT} color={dusk(seen(look.bottom, 0.34), finish === "black" ? 0.9 : 1)} rim={c.rimLow} edge={c.gold} />}
      <g className="hero-breath"><Upper look={look} c={c} /></g>
    </>
  );
}
