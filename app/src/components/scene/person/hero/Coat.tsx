// El abrigo. Una de las tres figuras de la credencial encendida: parada delante del eclipse, con un abrigo liviano, largo y con caída, que
// el viento le abre hacia un costado y le muestra el forro de oro. Casi todo es oscuro: la dibujan el filo de luz que le llega de atrás y
// pocos planos cortados a cuchillo. Se mira a 115 px de ancho, así que manda la silueta.
import type { ReactNode } from "react";
import { shade, type HairStyle, type PersonLook } from "../look.ts";
import { EAR_HAIR, EarHair, Face, Flower, GOLD, GOLDEN, Hoops, Needles, SAO, SaoHat, Skirt, TIP, dusk, faceShape, groomed, lift, liningOf, move, seen, settle, skirtShape, spotted, trousersOf, tuck, type Curve, type HeroFinish, type HeroProps, type SkirtCut, type Spot } from "./kit.tsx";

/** El filo: la luz de la hora en que llegó. Afuera la más encendida, adentro la más clara. */
const [RIM_OUT, RIM_IN] = ["var(--sky-3, #ff8a3c)", "var(--sky-4, #ffd9a0)"];

interface Cloth {
  /** El abrigo: de frente, el plano que agarra luz y el que no recibe nada. */
  coat: string; coatLit: string; coatDark: string;
  /** El forro, que es lo que muestra el viento. */
  lining: string; liningLit: string; liningDark: string;
  legs: string; legsLit: string; boots: string; bootsLit: string;
  /** Las agujas del ruedo, los vivos y los puños, y su mitad en sombra. */
  trim: string; trimDark: string;
}
const CLOTHS: Record<HeroFinish, Cloth> = {
  black: {
    coat: "#0E0B11", coatLit: "#2B222B", coatDark: "#050406", lining: GOLDEN.mid, liningLit: GOLDEN.lit, liningDark: GOLDEN.dark,
    legs: "#0B090D", legsLit: "#2A212A", boots: "#070609", bootsLit: "#332830", trim: GOLD, trimDark: "#A8701C",
  },
  color: {
    coat: "var(--event, #e8541e)", coatLit: "var(--event-light, #ff8a5c)", coatDark: "#1B0B12", lining: "#2A1019", liningLit: "#5A2431", liningDark: "#14070D",
    legs: "#160B12", legsLit: "#3A222D", boots: "#0E070B", bootsLit: "#442A35", trim: GOLD, trimDark: "#A8701C",
  },
  chrome: {
    coat: "#E3E8F7", coatLit: "#FFFFFF", coatDark: "#8E9BC9", lining: "#8D9ACB", liningLit: "#F4F6FF", liningDark: "#3A427A",
    legs: "#2B3166", legsLit: "#6E7BB8", boots: "#232A5E", bootsLit: "#6E7BB8", trim: "#FFFFFF", trimDark: "#6E7BB8",
  },
};

/** La tela de cada quien. Con la ropa que eligió, su color va en el forro, que es lo que muestra el viento, y en las piernas. */
function clothOf(look: PersonLook, finish: HeroFinish): Cloth {
  const [cloth, lining, trousers] = [CLOTHS[finish], liningOf(look), trousersOf(look)];
  return { ...cloth, ...(lining && { lining: lining.mid, liningLit: lining.lit, liningDark: lining.dark }), ...(trousers && { legs: trousers.dark, legsLit: trousers.lit }) };
}

/* ---- La silueta ---- */

// Todas las piezas giran para el mismo lado, el de las agujas del reloj: juntas en un solo trazo se suman, y no se hacen agujeros.

/** El vuelo del abrigo, visto por dentro: cae de la cintura y el viento se lo lleva a la derecha. */
const TAIL = "M158 140 C184 158 204 184 220 216 C234 244 248 266 270 276 C252 292 232 296 212 286 L210 318 L177 282 L164 304 L138 238 L121 248 L104 238 L88 262 L72 255 L54 266 C72 220 78 186 82 150 Z";
const LEG_L = "M92 164 L117 166 L113 236 L108 272 L106 298 L108 326 L68 326 C67 316 77 309 83 299 L81 262 C82 222 86 192 92 164 Z";
const LEG_R = "M112 166 L138 164 C148 188 157 216 160 250 L162 299 C168 309 179 316 178 326 L139 326 L138 298 L133 270 L123 236 Z";
const NECK = "M102 58 L126 58 L132 90 L96 90 Z";
const TORSO = "M94 72 L104 73 L114 88 L124 73 L134 72 L150 104 L139 152 L142 184 L90 184 L91 152 L78 104 Z";
const FRONT_L = "M108 88 L95 118 L100 150 L98 178 L82 182 L87 152 L79 118 L62 100 L60 86 L104 70 Z";
const FRONT_R = "M124 70 L168 86 L166 100 L151 118 L142 152 L148 184 L131 178 L130 150 L134 118 L120 88 Z";
/** Un brazo en el bolsillo, con el codo afuera: entre el brazo y el cuerpo pasa la luz. */
const ARM_L = "M80 114 L62 144 L91 170 L80 182 L42 159 C36 155 34 150 36 142 L48 108 L56 83 L74 80 Z";
const ARM_R = "M154 80 L173 84 L179 108 L187 148 C188 168 185 184 181 200 L165 197 C167 180 165 166 160 152 L148 114 Z";
const HAND_R = "M165 196 L181 199 C183 208 180 219 174 224 L166 218 Z";
/** Sentada: una mano en la rueda y la otra apoyada en la rodilla. */
const ARM_L_SEATED = "M80 116 L49 148 L56 174 L42 180 L31 152 C28 147 27 142 30 136 L48 106 L56 83 L74 80 Z";
const HAND_L_SEATED = "M41 177 L56 172 C60 181 57 190 50 192 L42 188 Z";
const ARM_R_SEATED = "M154 80 L173 84 L181 106 L194 138 C196 145 194 150 189 153 L156 176 L148 163 L172 142 L148 116 Z";
const HAND_R_SEATED = "M158 164 L164 172 C158 180 148 186 138 184 L138 175 Z";
const COLLAR_L = "M110 82 L98 108 L72 83 C76 72 84 63 95 58 L101 66 Z";
const COLLAR_R = "M127 66 L133 58 C144 63 152 72 156 83 L130 108 L118 82 Z";
/** La hoja de luz del brazo que da al eclipse. */
const BLADE_ARM = "M76 84 L60 90 L54 110 L41 143 L37 154 C35 151 35 147 36 142 L48 108 L56 83 L74 80 Z";
const BLADE_ARM_SEATED = "M76 84 L60 90 L53 109 L35 138 L29 148 C27 144 28 140 30 136 L48 106 L56 83 L74 80 Z";
/** La falda larga, que se va apenas con el mismo viento que el abrigo. */
const SKIRT: SkirtCut = { waist: [90, 139, 162], hem: [57, 181, 298], sag: 5 };

/** Sentada, el abrigo cae detrás de la silla y se abre para los dos lados. */
const TAIL_SEATED = "M66 190 L178 184 C214 202 238 230 268 252 C252 266 236 268 222 264 L228 312 L190 284 L166 296 L120 274 L78 296 L40 316 L18 296 L-14 300 C14 268 34 224 66 190 Z";
/** Las piernas abiertas y las rodillas adelante, como en un trono. */
const LEG_SEATED_L = "M114 222 C122 232 120 248 112 266 L107 300 L109 326 L67 326 C67 316 78 309 82 300 C78 282 69 262 67 242 C66 224 78 214 96 214 Z";
const LEG_SEATED_R = "M144 214 C162 214 174 224 173 242 C171 262 162 282 158 300 C162 309 173 316 173 326 L131 326 L133 300 L128 266 C120 248 118 232 126 222 Z";
const WHEEL_L = "M54 204A17 62 7 1 1 34 326A17 62 7 1 1 54 204Z";
const WHEEL_R = "M186 204A17 62 -7 1 1 206 326A17 62 -7 1 1 186 204Z";
const SEAT = "M62 222 L178 222 L176 258 L64 258 Z";

/** Mover, girar y agrandar una parte entera, como en el transform de un svg. */
type Matrix = readonly [number, number, number, number, number, number];
const matrix = (m: Matrix) => `matrix(${m.join(" ")})`;
const place = (d: string, [a, b, c, e, x, y]: Matrix): string => move(d, (px, py) => [a * px + c * py + x, b * px + e * py + y]);
/** De pie, el cuerpo se inclina apenas contra el viento, desde la cadera: quieta, pero nada la mueve. */
const STANDING: Matrix = [0.9988, -0.0488, 0.0488, 0.9988, -8.45, -2.5];
/** En la silla, el cuerpo baja hasta el asiento, casi del mismo tamaño que de pie. */
const SEATED: Matrix = [1.1, -0.028, 0.03, 1.1, -10.5, 48];
/** La cabeza es chica para el cuerpo: entra casi seis veces en el alto. Sentada mide lo mismo que parada. */
const headAt = ({ wheelchair }: PersonLook): Matrix => (wheelchair ? [0.84, 0, 0, 0.84, 18.2, 14] : [0.91, 0, 0, 0.91, 10.3, 9]);
/** La cara, en el papel de los peinados. */
const FACE_AT: Spot = { k: 1.043, x: -11.2, y: 3 };

/* ---- La cabeza ---- */

/** Lo que cuelga atrás. */
const BEHIND: Partial<Record<HairStyle, string>> = {
  long: "M136 8 C150 20 160 32 168 48 C178 64 194 76 218 74 C206 86 190 88 177 82 C180 92 188 99 204 98 C178 114 152 114 134 106 L100 106 L90 98 L72 106 C78 70 78 40 92 14 Z",
  headscarf: "M138 24 C146 34 152 42 160 54 C170 70 182 82 202 86 C184 98 166 98 150 88 L112 100 L76 88 C82 66 80 48 90 24 Z",
  curls: "M140 10 C155 20 156 38 143 47 L86 47 C73 38 72 22 88 10 Z",
};
/** El contorno de cada peinado, de frente. */
const HAIR: Record<HairStyle, string> = {
  short: "M89 38 L86 20 C86 4 98 -8 116 -9 L128 -12 L128 -7 L142 -5 L138 1 C143 8 144 20 139 38 L135 24 L124 15 L112 19 L104 14 L94 24 Z",
  long: "M88 50 C82 18 94 -8 116 -8 C138 -8 146 18 140 50 L135 28 C130 18 122 13 110 10 C104 20 94 26 92 36 Z",
  bun: "M89 36 C84 16 92 0 106 -5 C100 -12 104 -24 115 -24 C126 -24 130 -12 123 -5 C137 0 144 16 139 36 L133 20 L114 12 L95 20 Z",
  braids: "M81 50 C75 14 92 -8 114 -8 C136 -8 153 14 148 52 L139 46 L138 34 L134 24 L114 8 L94 24 L90 34 L90 46 Z",
  hat: "",
  curls: "M88 36 C76 34 72 22 80 14 C76 2 86 -9 98 -8 C104 -17 120 -18 127 -10 C140 -12 152 0 147 12 C156 20 152 34 140 36 C139 27 133 21 125 21 C119 17 109 17 103 21 C95 21 89 27 88 36 Z",
  headscarf: "M114 -5 C134 -5 144 12 142 34 C142 52 146 66 154 80 L134 91 L114 97 L96 91 L76 80 C82 66 86 52 86 34 C84 12 94 -5 114 -5 Z",
  chullo: "M84 32 C83 8 98 -8 114 -9 C131 -8 146 8 144 32 L148 56 L142 70 L138 46 L138 23 L90 23 L90 46 L86 70 L80 56 Z",
};
const BRAID_L = move("M90 38 L94 48 L97 56 L93 64 L96 73 L92 81 L94 90 L90 98 L91 106 L88 112 L93 124 L86 134 L80 122 L83 112 L81 105 L83 97 L80 89 L83 80 L80 71 L84 62 L82 53 L85 40 Z", (x, y) => [x - 4, y]);
const BRAID_R = move("M142 40 L144 55 L149 63 L147 72 L152 79 L153 88 L158 94 L159 101 L166 110 L166 122 L153 116 L154 105 L149 101 L147 94 L140 88 L140 80 L134 73 L136 64 L131 56 L134 48 L137 40 Z", (x, y) => [x + 5, y]);

/** Con sombrero o con gorro, el pelo largo suma un mechón que cae por delante del hombro. */
const LOCK = "M94 24 C86 40 88 58 82 74 C78 86 80 98 88 110 C96 100 99 88 96 74 C93 58 94 44 99 34 Z";
/** Lo que asoma abajo del sombrero, en el papel de los peinados: lo de atrás y lo de adelante. */
const UNDER = {
  ear: { behind: "", front: settle(EAR_HAIR, FACE_AT) },
  long: { behind: tuck(BEHIND.long!), front: tuck(HAIR.long) + LOCK },
  braids: { behind: "", front: tuck(HAIR.braids) + BRAID_L + BRAID_R },
};
const FLOWERS: Partial<Record<HairStyle, readonly [x: number, y: number]>> = { long: [92, 22], braids: [92, 22], bun: [101, -4], curls: [86, 23], short: [91, 18], hat: [93, 11], chullo: [89, 21] };

const POMPOM = "M114 -22 L121 -18 L122 -11 L114 -6 L106 -11 L107 -18 Z";

/** Una pieza a contraluz: el filo queda en los bordes que miran al eclipse, arriba y a la izquierda, y el resto se come la luz. */
const Lit = ({ d, fill, by = 1.5, rim = RIM_OUT }: { d: string; fill: string; by?: number; rim?: string }) => (
  <>
    <path d={d} fill={rim} />
    <path d={d} fill={fill} transform={`translate(${by} ${by})`} />
  </>
);

/** El contorno de la cabeza, ya en su lugar. */
function headShapes(look: PersonLook): string[] {
  const { hair } = look;
  const under = look.under && UNDER[look.under.cut];
  const face = settle(faceShape(look) + (hair === "hat" ? SAO : ""), FACE_AT);
  const head = [face, HAIR[hair], BEHIND[hair] ?? "", ...(hair === "braids" ? [BRAID_L, BRAID_R] : []), ...(hair === "chullo" ? [POMPOM] : []), ...(under ? [under.behind, under.front] : [])];
  return head.map((d) => place(d, headAt(look)));
}

/** Todo el contorno, en partes: lo que mueve el viento, lo que pisa y lo que respira. */
function shapes(look: PersonLook): { wind: string; lower: string; upper: string } {
  const { wheelchair } = look;
  const arms = wheelchair ? [ARM_L_SEATED, HAND_L_SEATED, ARM_R_SEATED, HAND_R_SEATED] : [ARM_L, ARM_R, HAND_R];
  const upper = [NECK, TORSO, FRONT_L, FRONT_R, COLLAR_L, COLLAR_R, ...arms, ...headShapes(look)];
  return {
    wind: wheelchair ? TAIL_SEATED : TAIL,
    lower: (wheelchair ? [SEAT, WHEEL_L, WHEEL_R, LEG_SEATED_L, LEG_SEATED_R] : [LEG_L, LEG_R, ...(look.skirt ? [skirtShape(SKIRT)] : [])]).join(""),
    upper: upper.map((d) => place(d, wheelchair ? SEATED : STANDING)).join(""),
  };
}
/** Con esto se dibuja el resplandor. */
export const coatShape = (look: PersonLook): string[] => Object.values(shapes(look));

/** Los ruedos donde va la hilera de agujas. */
const HEM_LEFT: Curve = [[68, 249], [79, 243], [92, 249]];
const HEM_RIGHT: Curve = [[209, 268], [224, 289], [256, 282]];

function Tail({ c }: { c: Cloth }) {
  return (
    <>
      <Lit d={TAIL} fill={c.lining} rim={RIM_IN} />
      {/* Los pliegues: cada uno, un plano */}
      <path d="M100 152 L150 150 L162 200 L176 282 L164 302 L138 238 L121 247 L105 238 Z" fill={c.liningDark} />
      <path d="M148 186 L176 281 L164 300 L156 280 Z" fill={c.liningLit} />
      <path d="M160 142 C176 190 194 240 212 288 L210 316 L178 282 C172 236 162 190 150 150 Z" fill={c.liningDark} />
      <path d="M166 148 C190 168 208 198 220 228 L238 262 C212 240 186 196 166 148 Z" fill={c.liningLit} />
      {/* El paño: a la izquierda cae derecho, a la derecha la punta se da vuelta */}
      <path d="M212 286 L200 250 C220 270 244 280 268 277 C251 292 232 296 212 286 Z" fill={c.coat} />
      <path d="M212 286 L200 250 C212 264 226 272 240 276 Z" fill={c.coatLit} />
      <path d="M84 152 L100 156 L96 220 L88 260 L73 254 L57 264 C74 222 80 188 84 152 Z" fill={c.coat} />
      <path d="M84 168 L88 172 C86 206 80 232 72 253 L59 261 C74 226 80 198 84 168 Z" fill={c.coatLit} />
      <path d="M58 263.5 L73 254 L88 259.5 M213 286 C232 295 251 291 267 277.5" fill="none" stroke={c.trim} strokeWidth="2.4" />
      <Needles curve={HEM_LEFT} count={3} half={5.4} marks={1} lit={c.trim} dark={c.trimDark} />
      <Needles curve={HEM_RIGHT} count={4} half={6} marks={1} lit={c.trim} dark={c.trimDark} />
    </>
  );
}

function Legs({ look, c }: { look: PersonLook; c: Cloth }) {
  return (
    <>
      <Lit d={LEG_R} fill={c.boots} />
      <Lit d={LEG_L} fill={c.boots} />
      {!look.skirt && (
        <path d="M137 176 L148 208 L156 256 L145 256 L139 210 ZM95 176 L105 180 L99 214 L94 252 L84 254 C86 216 90 196 95 176 Z" fill={c.legsLit} />
      )}
      <path d="M84 268 L94 266 L93 298 L79 318 L72 322 C74 313 83 307 87 299 ZM149 266 L157 267 L159 299 C163 306 171 312 174 320 L166 316 L152 300 Z" fill={c.bootsLit} />
      {/* La caña de la bota, con su vivo */}
      <path d="M81.5 261 L96 268 L110.5 259 L110 263 L96 272 L81.5 265 ZM131 259 L146 268 L160.5 261 L160.5 265 L146 272 L132 263 Z" fill={c.bootsLit} />
      <path d="M67.6 322 L108 322 L108 326 L68 326 ZM139 322 L178.4 322 L178 326 L139 326 Z" fill={c.trim} />
    </>
  );
}

function Torso({ look, c, finish }: { look: PersonLook; c: Cloth; finish: HeroFinish }) {
  // Lo de abajo del abrigo es de su color de siempre: así no son todas el mismo abrigo
  const shirt = dusk(seen(look.top, 0.3), look.vivid ? 0.74 : finish === "black" ? 0.5 : 0.62);
  return (
    <>
      <path d={TORSO} fill={shirt} />
      <path d="M97 72 L104 73 L114 88 L124 73 L128 73 L114 95 L108 104 L96 100 Z" fill={lift(shirt, 0.16)} />
      <path d="M100 96 L112 100 L106 184 L98 184 L100 150 L96 118 Z" fill={lift(shirt, 0.16)} />
      <path d="M126 100 L133 112 L130 150 L131 184 L122 184 Z" fill={dusk(shirt, 0.55)} />
      <Lit d={FRONT_R} fill={c.coat} rim={c.coatLit} />
      <Lit d={FRONT_L} fill={c.coat} />
      <path d="M66 90 L88 82 L84 108 L92 122 L95 152 L91 176 L88 152 L81 118 L66 102 Z" fill={c.coatLit} />
      <path d="M150 84 L165 90 L163 100 L150 116 L141 152 L145 180 L138 178 L136 150 L142 116 Z" fill={c.coatDark} opacity={finish === "black" ? 1 : 0.45} />
      {/* Los vivos de la abertura */}
      <path d="M96 122 L100 150 L98 178 M133.4 122 L130 150 L131 178" fill="none" stroke={c.trim} strokeWidth="2" strokeLinejoin="round" />
      {/* El hombro que da al eclipse, cortado por la luz */}
      <path d="M102 73 L62 87 L70 88 L98 81 Z" fill={RIM_IN} />
    </>
  );
}

function Arms({ look, c, finish }: { look: PersonLook; c: Cloth; finish: HeroFinish }) {
  const dark = finish === "black" ? 1 : 0.45;
  const skin = dusk(look.skin, 0.85);
  if (look.wheelchair) {
    return (
      <>
        <Lit d={HAND_R_SEATED} fill={skin} />
        <Lit d={ARM_R_SEATED} fill={c.coat} rim={c.coatLit} />
        <path d="M174 96 L190 138 L156 172 L151 164 L176 142 L160 112 Z" fill={c.coatDark} opacity={dark} />
        <Lit d={HAND_L_SEATED} fill={skin} />
        <Lit d={ARM_L_SEATED} fill={c.coat} />
        <path d="M66 88 L74 96 L52 126 L42 144 L46 172 L43 174 L34 150 C32 146 32 142 34 138 L52 108 Z" fill={c.coatLit} />
        <path d={BLADE_ARM_SEATED} fill={RIM_IN} />
        <path d="M40 172 L53 167 L56 174 L42 180 ZM153 160 L161 172 L156 176 L148 163 Z" fill={c.trim} />
      </>
    );
  }
  return (
    <>
      <Lit d={HAND_R} fill={skin} />
      <path d="M174 200 L172 212 L174 224 C180 219 183 208 181 200 Z" fill={dusk(look.skin, 0.55)} />
      <Lit d={ARM_R} fill={c.coat} rim={c.coatLit} />
      <path d="M170 94 L176 110 L184 150 C185 168 183 184 179 198 L174 197 C176 176 174 160 168 146 Z" fill={c.coatDark} opacity={dark} />
      <path d="M160 92 L166 100 L170 140 L162 148 L152 116 Z" fill={c.coatLit} />
      <path d="M165.5 186 L183 189 L181 200 L165 197 Z" fill={c.coatDark} />
      <Needles curve={[[165.5, 191.5], [173, 193], [181.5, 194.8]]} count={2} half={4.8} marks={1} lit={c.trim} dark={c.trimDark} />
      <Lit d={ARM_L} fill={c.coat} />
      <path d="M66 88 L74 98 L56 128 L48 146 L78 172 L74 175 L46 157 C41 154 40 150 42 144 L54 108 Z" fill={c.coatLit} />
      <path d={BLADE_ARM} fill={RIM_IN} />
    </>
  );
}

/** Su credencial, de oro como el número, con la aguja de la marca: lo único que brilla de cerca. */
const Badge = ({ finish }: { finish: HeroFinish }) => {
  const [edge, plate, lit] = finish === "chrome" ? ["#6E7BB8", "#E3E8F7", "#FFFFFF"] : ["#A8701C", GOLD, "#FFF0BF"];
  return (
    <>
      <path d="M99 84 L114 111 M129 84 L116 111" fill="none" stroke="var(--event-light, var(--marca-punta))" strokeWidth="3.8" />
      <g transform="rotate(-5 115 110)">
        <path d="M101 105 L129 105 L135 111 L135 145 L129 151 L101 151 L95 145 L95 111 Z" fill={plate} opacity=".26" />
        <path d="M103 109 L127 109 L131 113 L131 145 L127 149 L103 149 L99 145 L99 113 Z" fill={edge} />
        <path d="M103 109 L127 109 L131 113 L131 142 L127 146 L103 146 L99 142 L99 113 Z" fill={plate} />
        <path d="M103 109 L122 109 L104 146 L103 146 L99 142 L99 113 Z" fill={lit} />
        <path d="M103.5 128 A11.5 11.5 0 1 1 126.5 128 A11.5 11.5 0 0 1 103.5 128 Z" fill="#120B10" />
        <path d="M121.5 118.7 L118.8 130.6 L111.2 125.4 Z" fill={TIP} />
        <path d="M108.5 137.3 L111.2 125.4 L118.8 130.6 Z" fill="#FFF8EC" />
      </g>
    </>
  );
};

const Collar = ({ c }: { c: Cloth }) => (
  <>
    <Lit d={COLLAR_R} fill={c.coat} rim={c.coatLit} />
    <path d="M128.5 68 L133 61 C140 64 146 69 150 75 L129 97 L121 82 Z" fill={c.liningDark} />
    <Lit d={COLLAR_L} fill={c.coat} />
    <path d="M99.5 68 L95 61 C88 64 82 69 78 76 L98 98 L107 82 Z" fill={c.lining} />
    <path d="M95 61 C88 64 82 69 78 76 L86 84 L97 66 Z" fill={c.liningLit} />
  </>
);

/** Los planos de cada peinado, encima de su contorno: el que agarra luz y el que no. */
const PLANES: Record<HairStyle, (color: string) => ReactNode> = {
  short: (color) => <><path d="M90 22 C90 8 100 -4 116 -6 L106 4 L104 13 L94 22 Z" fill={lift(color, 0.2)} /><path d="M128 -7 L138 2 C143 10 143 22 139 36 L135 24 L124 15 L128 4 Z" fill={dusk(color, 0.5)} /></>,
  long: (color) => <><path d="M90 40 C86 18 96 -4 114 -5 L108 9 C102 20 94 26 91 38 Z" fill={lift(color, 0.2)} /><path d="M126 -5 C140 2 145 22 140 48 L135 28 C130 18 122 13 112 10 Z" fill={dusk(color, 0.55)} /></>,
  bun: (color) => <><path d="M106 -10 C105 -18 110 -22 115 -22 L111 -8 ZM91 30 C88 14 96 2 110 -3 L104 14 L95 19 Z" fill={lift(color, 0.2)} /><path d="M122 -3 C136 2 143 16 139 35 L133 20 L114 12 Z" fill={dusk(color, 0.55)} /></>,
  braids: (color) => <><path d="M91 34 C87 14 96 -4 113 -5 L113 7 L94 23 Z" fill={lift(color, 0.2)} /><path d="M116 -6 C134 -6 145 14 139 38 L134 24 L115 8 Z" fill={dusk(color, 0.6)} /></>,
  hat: () => null,
  curls: (color) => <><path d="M84 28 C78 24 80 16 86 14 C82 4 90 -4 99 -3 C104 -11 114 -13 120 -9 L112 2 L104 4 L102 14 L92 18 Z" fill={lift(color, 0.2)} /><path d="M128 -6 C140 -8 149 2 144 13 C152 20 149 32 141 34 C139 27 133 21 125 21 L130 10 L126 2 Z" fill={dusk(color, 0.55)} /></>,
  headscarf: () => null,
  chullo: (color) => <><path d="M88 28 C87 8 100 -5 113 -7 L104 14 L90 23 L90 44 L87 62 L83 54 Z" fill={lift(color, 0.2)} /><path d="M120 -7 C134 -3 144 10 142 32 L146 56 L142 66 L138 44 L138 23 L126 12 Z" fill={dusk(color, 0.6)} /><path d="M86 17 C104 11 124 11 142 17 L143 24 C124 18 104 18 85 24 Z" fill={GOLD} /><path d="M89 8 C104 3 124 3 139 8 L140 11 C124 6 104 6 88 11 Z" fill={GOLD} /><path d={POMPOM} fill={GOLD} /><path d="M87 66 L84 90 L88 90 L90 67 ZM139 67 L158 86 L161 82 L142 65 Z" fill={GOLD} /></>,
};

/** El pañuelo rodea la cara: el hueco se recorta en el mismo trazo. */
const SCARF_HOLE = "M114 12 C101 12 92 21 92 34 C92 49 102 65 114 66 C126 65 136 49 136 34 C136 21 127 12 114 12 Z";
function Scarf({ color }: { color: string }) {
  return (
    <>
      <path fillRule="evenodd" d={HAIR.headscarf + SCARF_HOLE} fill={color} />
      <path d="M114 -5 C94 -5 84 12 86 34 L87.5 34 C87 14 97 -3 114 -3.3 Z" fill={RIM_IN} />
      <path d="M91 32 C91 14 98 2 112 0 L108 12 C98 14 92 22 92 34 C92 45 96 54 104 61 L98 88 L80 79 C88 64 91 48 91 32 Z" fill={lift(color, 0.2)} />
      <path d="M122 -4 C136 0 144 14 142 34 C142 52 146 66 153 80 L134 90 L116 95 L118 65.5 C127 64 136 49 136 34 C136 23 130 15 121 12.5 Z" fill={dusk(color, 0.55)} />
      <path d="M93 26 C97 16 105 11.5 114 11.5 C123 11.5 131 16 135 26 C129 19 121 17 114 17 C107 17 99 19 93 26 Z" fill={GOLD} />
      <path d="M101 62 L116 74 L140 78 L114 82 Z" fill={lift(color, 0.2)} />
    </>
  );
}

function Behind({ look }: { look: PersonLook }) {
  const { hair, hairColor, under } = look;
  const d = under ? UNDER[under.cut].behind : BEHIND[hair];
  if (!d) return null;
  const color = under?.color ?? hairColor;
  return <><Lit d={d} fill={shade(color, 0.5)} />{(under || hair === "long") && <path d="M146 40 C158 58 172 80 204 77 C190 84 172 80 160 68 C164 84 176 94 192 97 C168 102 150 86 146 40 Z" fill={lift(shade(color, 0.7), 0.16)} />}</>;
}

function Head({ look, c }: { look: PersonLook; c: Cloth }) {
  const { hair, hairColor, under } = look;
  const flower = look.flower && FLOWERS[hair];
  return (
    <>
      <g transform={spotted(FACE_AT)}>
        <path d={faceShape(look)} fill={RIM_IN} transform="translate(-1.5 -1)" />
        <Face look={look} rim={RIM_IN} />
      </g>
      {under && <Under cut={under.cut} color={under.color} trim={c.trim} />}
      {hair === "hat" && <g transform={spotted(FACE_AT)}><SaoHat color={hairColor} rim={RIM_IN} hair={under?.color ?? look.brim} /></g>}
      {hair === "braids" && <Braids color={hairColor} trim={c.trim} />}
      {hair === "headscarf" ? <Scarf color={shade(hairColor, 0.9)} /> : hair !== "hat" && <><Lit d={HAIR[hair]} fill={shade(hairColor, 0.88)} by={1.6} rim={RIM_IN} />{PLANES[hair](hairColor)}</>}
      <g transform={spotted(FACE_AT)}><Hoops look={look} /></g>
      {flower && <Flower x={flower[0]} y={flower[1]} r={9} />}
    </>
  );
}

/** El pelo que asoma debajo del sombrero o del gorro. */
function Under({ cut, color, trim }: { cut: keyof typeof UNDER; color: string; trim: string }) {
  if (cut === "ear") return <g transform={spotted(FACE_AT)}><EarHair color={color} rim={RIM_IN} /></g>;
  return (
    <>
      <Lit d={tuck(HAIR[cut])} fill={shade(color, 0.88)} rim={RIM_IN} />
      {cut === "braids" ? <Braids color={color} trim={trim} /> : <><Lit d={LOCK} fill={color} by={1.3} /><path d="M92 34 C88 52 90 64 86 78 C83 88 84 96 88 103 C88 92 92 84 91 72 C89 58 90 46 92 34 Z" fill={lift(color, 0.24)} /></>}
    </>
  );
}

/** Las trenzas caen por delante del abrigo, y el viento se lleva una. El filo va por los dos lados: contra lo negro, un pelo negro se pierde. */
const Braids = ({ color, trim }: { color: string; trim: string }) => (
  <>
    <path d={BRAID_L + BRAID_R} fill={color} stroke={RIM_OUT} strokeWidth="1.6" strokeLinejoin="round" />
    <path d={BRAID_L} fill={lift(color, 0.1)} />
    <path d={BRAID_R} fill={color} />
    <path d="M82 46 L93 56 L89 64 L78 53 ZM80 62 L92 73 L88 81 L76 71 ZM79 80 L90 90 L86 98 L76 89 ZM79 97 L87 106 L84 112 L77 105 ZM149 55 L154 63 L141 64 L136 56 ZM152 72 L157 79 L145 80 L139 73 ZM158 88 L163 94 L152 94 L145 88 Z" fill={lift(color, 0.34)} />
    <path d="M77 109 L91 109 L90 115 L79 115 ZM148 104 L160 102 L161 108 L150 111 Z" fill={trim} />
  </>
);

const TailSeated = ({ c }: { c: Cloth }) => (
  <>
    <Lit d={TAIL_SEATED} fill={c.lining} rim={RIM_IN} />
    <path d="M66 192 L176 188 C200 214 216 246 224 270 L225 304 L190 283 L166 294 L120 274 L78 294 L41 313 L30 300 C44 262 52 226 66 192 Z" fill={c.liningDark} />
    <path d="M62 196 C40 222 26 262 -8 297 L18 293 L34 308 C40 268 50 230 62 196 Z" fill={c.liningLit} />
    <path d="M180 188 C212 206 232 232 262 253 C232 248 200 226 180 188 Z" fill={c.liningLit} />
    <path d="M222 264 L210 240 C226 252 246 256 266 253 C252 265 236 268 222 264 Z" fill={c.coat} />
  </>
);

/** La silla, de frente y con las ruedas abiertas, como las de competir. */
function Chair({ c }: { c: Cloth }) {
  return (
    <>
      {[{ d: WHEEL_L, spokes: "M53 208 L35 322 M27 262 L61 268 M31 232 L55 304 M58 232 L31 304" }, { d: WHEEL_R, spokes: "M187 208 L205 322 M213 262 L179 268 M209 232 L185 304 M182 232 L209 304" }].map(({ d, spokes }) => (
        <g key={d}>
          <path d={d} fill={c.coatDark} />
          <path d={spokes} fill="none" stroke={c.trim} strokeWidth="1.5" />
          <path d={d} fill="none" stroke={c.bootsLit} strokeWidth="8" />
          <path d={d} fill="none" stroke={RIM_IN} strokeWidth="2.2" />
        </g>
      ))}
      <path d={SEAT} fill={c.coatDark} />
      <path d="M92 236 L148 236 L141 286 L130 276 L120 302 L111 278 L100 286 Z" fill={c.lining} />
      <path d="M120 236 L148 236 L141 286 L130 276 L120 302 Z" fill={c.liningDark} />
      <Lit d={LEG_SEATED_R} fill={c.legs} />
      <Lit d={LEG_SEATED_L} fill={c.legs} />
      <path d="M71 242 C71 228 80 219 96 218 L106 226 L88 238 L87 262 L92 284 L84 284 C78 268 72 254 71 242 Z" fill={c.legsLit} />
      <path d="M150 222 C162 222 170 232 169 244 C166 262 162 274 158 284 L152 284 L156 246 Z" fill={c.legsLit} />
      <path d="M86 292 L96 291 L93 302 L78 318 L71 322 C73 314 82 309 86 301 ZM146 291 L155 292 L155 301 C159 309 166 314 169 320 L160 316 L148 302 Z" fill={c.bootsLit} />
      <path d="M80 284 L91 283 L92 290 L82 291 ZM149 283 L160 284 L158 291 L148 290 Z" fill={c.trim} />
      <path d="M64 326 L176 326 L174 331 L66 331 Z" fill={c.trim} />
    </>
  );
}

/** Un hilo de luz por todo el borde: del lado oscuro es lo único que la separa del eclipse. En cromo el fondo es claro, y el hilo es de plata. */
const threadOf = (c: Cloth, finish: HeroFinish) => ({ fill: c.coatDark, stroke: finish === "chrome" ? "#5F6BA6" : RIM_OUT, strokeWidth: 4, strokeLinejoin: "round" }) as const;

/** Qué parte del papel ocupa cada muestra del ropero (pass/wardrobe): la cabeza con su cuello, y la ropa sin nadie adentro. */
export const BUST_BOX = "62 -23 104 104";
export const OUTFIT_BOX = "50 70 226 226";

/** De los hombros para arriba, para elegir qué lleva en la cabeza. */
export function Bust({ look: person, finish }: HeroProps) {
  const look = groomed(person);
  const c = clothOf(look, finish);
  const head = matrix(headAt(look));
  return (
    <>
      <path d={[NECK, COLLAR_L, COLLAR_R, ...headShapes(look)].join("")} {...threadOf(c, finish)} />
      <g transform={head}><Behind look={look} /></g>
      <path d={NECK} fill={dusk(look.skin, 0.55)} />
      <Collar c={c} />
      <g transform={head}><Head look={look} c={c} /></g>
    </>
  );
}

/** El abrigo colgado, para elegir la ropa: el forro que muestra el viento, lo de abajo y la pollera o el pantalón. */
export function Outfit({ look, finish }: HeroProps) {
  const c = clothOf(look, finish);
  const thread = threadOf(c, finish);
  return (
    <>
      <path d={TAIL} {...thread} />
      <Tail c={c} />
      <path d={(look.skirt ? [skirtShape(SKIRT)] : [LEG_L, LEG_R]).join("")} {...thread} />
      {look.skirt ? <Skirt cut={SKIRT} color={skirtColor(look, finish)} rim={RIM_OUT} edge={c.trim} /> : <Legs look={look} c={c} />}
      <path d={[TORSO, FRONT_L, FRONT_R, COLLAR_L, COLLAR_R].join("")} {...thread} />
      <Torso look={look} c={c} finish={finish} />
      <Collar c={c} />
    </>
  );
}

const skirtColor = ({ bottom }: PersonLook, finish: HeroFinish): string => dusk(seen(bottom, 0.34), finish === "black" ? 0.9 : 1);

export function Coat({ look: person, finish }: HeroProps) {
  const look = groomed(person);
  const c = clothOf(look, finish);
  const { wind, lower, upper } = shapes(look);
  const head = matrix(headAt(look));
  const thread = threadOf(c, finish);
  return (
    <>
      <g className="hero-wind">
        <path d={wind} {...thread} />
        {look.wheelchair ? <TailSeated c={c} /> : <Tail c={c} />}
      </g>
      <path d={lower} {...thread} />
      {look.wheelchair ? <Chair c={c} /> : <Legs look={look} c={c} />}
      {look.skirt && <Skirt cut={SKIRT} color={skirtColor(look, finish)} rim={RIM_OUT} edge={c.trim} />}
      <g className="hero-breath">
        <path d={upper} {...thread} />
        <g transform={matrix(look.wheelchair ? SEATED : STANDING)}>
          <g transform={head}><Behind look={look} /></g>
          <path d={NECK} fill={dusk(look.skin, 0.55)} />
          <Torso look={look} c={c} finish={finish} />
          <Arms look={look} c={c} finish={finish} />
          <Collar c={c} />
          <g transform={head}><Head look={look} c={c} /></g>
          <Badge finish={finish} />
        </g>
      </g>
    </>
  );
}
