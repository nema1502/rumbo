// La calle. Otra de las tres figuras de la credencial encendida: campera de noche con la capucha caída, una mano en el bolsillo y la otra
// mostrando la credencial que se ganó.
//
// El eclipse está atrás y arriba, así que la luz se dibuja desde el borde: cada prenda va tres veces, primero del color de la luz,
// después del resplandor y encima la tela, un poco más chica. Lo que asoma es el filo, más ancho donde más pega.
import type { ReactNode } from "react";
import { shade, type HairStyle, type PersonLook } from "../look.ts";
import { EAR_HAIR, EarHair, Face, Flower, GOLD, GOLDEN, Hoops, SAO, SaoHat, Skirt, TIP, dusk, faceShape, groomed, lift, liningOf, move, seen, settle, skirtShape, spotted, trousersOf, tuck, type HeroFinish, type HeroProps, type SkirtCut, type Spot } from "./kit.tsx";

// ---------------------------------------------------------------------------------------------------------------- Cuentas

/** Achica un trazo hacia un punto fijo: del otro lado queda asomando el filo. */
const carve = (d: string, [ax, ay]: Anchor, wide: number, tall = wide) => move(d, (x, y) => [ax + (x - ax) * wide, ay + (y - ay) * tall]);
type Anchor = readonly [x: number, y: number];

/** Las mangas caen del hombro y no se inflan: lo que sale de más se acerca al cuerpo. */
const slim = (d: string) => move(d, (x, y) => {
  const near = x < 58 ? 58 - (58 - x) * 0.66 : x > 183 ? 183 + (x - 183) * 0.66 : x;
  const out = Math.max(0, 76 - near, near - 165);
  return [near, y < 110 ? y + out * 0.34 * (1 - Math.max(0, y - 74) / 36) : y];
});
/** El pantalón se afina de la rodilla para abajo, alrededor de cada pierna. */
const slender = (d: string) => move(d, (x, y) => {
  const by = 1 - 0.24 * Math.max(0, Math.min(1, (y - 176) / 110));
  const axis = x < 120.5 + (y - 200) * 0.12 ? 96 : 172;
  return [axis + (x - axis) * by, y];
});

/** Del otro lado del cuerpo. */
const mirror = (d: string) => move(d, (x, y) => [241 - x, y]);

/** De los dos lados, en un solo trazo. */
const sides = (d: string) => d + mirror(d);

/** La cabeza va apenas ladeada: de frente y derecha parece una foto de documento. */
const TILT = 3.5;
const tilt = (d: string) => {
  const [cos, sin] = [Math.cos((TILT * Math.PI) / 180), Math.sin((TILT * Math.PI) / 180)];
  return move(d, (x, y) => [120 + (x - 120) * cos - (y - 84) * sin, 84 + (x - 120) * sin + (y - 84) * cos]);
};
const tilted = `rotate(${TILT} 120 84)`;

/** Un contorno de rulos: puntos en una elipse, y entre uno y otro la curva se infla. */
function cloud(cx: number, cy: number, rx: number, ry: number, lumps: number, puff = 1.28): string {
  const at = (turn: number, by: number) => `${(cx + Math.cos(turn) * rx * by).toFixed(1)} ${(cy + Math.sin(turn) * ry * by).toFixed(1)}`;
  const step = (Math.PI * 2) / lumps;
  return `M${at(0, 1)}${Array.from({ length: lumps }, (_, i) => `Q${at((i + 0.5) * step, puff)} ${at((i + 1) * step, 1)}`).join("")}Z`;
}

// ----------------------------------------------------------------------------------------------------------------- Colores

interface Cloth { base: string; plane: string; deep: string }
interface Paint { lining: number; shine: string; wheel: string; edge: string; glow: string; jacket: Cloth; pants: Cloth; under: string; metal: string; metalDark: string; sole: string; card: string; ink: string }

const NIGHT: Cloth = { base: "#0d0c12", plane: "#262330", deep: "#050407" };
const PAINT: Record<HeroFinish, Paint> = {
  black: { lining: 0.46, shine: "var(--sky-3)", wheel: GOLD, edge: "var(--sky-4)", glow: "var(--sky-3)", jacket: NIGHT, pants: { base: "#100e15", plane: "#2a2733", deep: "#060508" }, under: "#050407", metal: GOLD, metalDark: "#A8701C", sole: GOLD, card: "#FFF3D2", ink: "#1a1206" },
  color: { lining: 0.42, shine: "var(--sky-4)", wheel: GOLD, edge: "var(--sky-4)", glow: "var(--event-light)", jacket: { base: "var(--event)", plane: "var(--event-light)", deep: "rgba(70, 8, 14, 0.5)" }, pants: { base: "#15131b", plane: "#302c3a", deep: "#08070b" }, under: "#0d0c12", metal: GOLD, metalDark: "#A8701C", sole: "#FFF3D2", card: "#FFF8E8", ink: "#1a1206" },
  chrome: { lining: 0.8, shine: "#ffffff", wheel: "#ffffff", edge: "#2b3560", glow: "#ffffff", jacket: { base: "#e3e8f6", plane: "#ffffff", deep: "#8592c4" }, pants: { base: "#a9b6da", plane: "#f7f9ff", deep: "#46538a" }, under: "#2b3560", metal: "#6a79b2", metalDark: "#2b3560", sole: "#ffffff", card: "#ffffff", ink: "#1b2244" },
};

// ------------------------------------------------------------------------------------------------------------------ Trazos

const HOOD = "M120 53C102 50 87 57 80 71L70 86L171 86L161 71C154 57 139 50 120 53Z";
const LINING = "M120 57C107 56 95 63 92 76L106 100L135 100L149 76C146 63 134 56 120 57Z";
const COLLAR = "M90 66C83 74 80 84 82 94L107 116L114 100L104 87C97 81 93 74 90 66Z";
const JACKET = slim("M92 72L68 77C61 80 59 86 61 94L71 138L72 162L83 173L158 173L169 162L171 138L180 94C182 86 180 80 173 77L149 72Z");
const OPENING = "M106 88L135 88L140 174L101 174Z";

/** La mano en el bolsillo: el codo afuera, y entre el brazo y el cuerpo pasa la luz. */
const POCKET_ARM = slim("M153 75L181 75C192 77 198 85 199 98L208 126L216 142C217 151 213 158 205 162L177 185L158 179L157 166L182 144L164 110Z");
/** En la silla de ruedas esa mano va en el aro, lista para salir. */
const WHEEL_ARM = "M153 75L172 80C184 84 189 90 192 102L210 130L217 150L210 174L206 198L185 196L187 174L194 151L178 128L164 110Z";
/** La otra sube con la credencial. */
const SHOW_ARM = slim("M88 75L60 75C49 77 43 85 42 98L33 126L25 144C24 155 28 163 37 167L62 168L97 153L88 129L64 137L80 108Z");

const PANTS_L = slender("M84 168C79 196 74.8 230 73.3 262C73 276 67.5 284 63.9 293L60.4 303L68.7 308L65.9 313L87 316L110.9 313L115.5 305L111.2 298L117.8 290C114.3 262 116.8 232 123.2 200L123 168Z");
const PANTS_R = slender("M157 168C166.3 198 179.7 232 188.7 262C193.1 276 198.9 284 204.7 292L210.5 300L204.1 306L208.7 312L186.1 316L161.8 313L153.9 304L158.2 297L150.4 289C145.7 262 136.7 232 123.5 200L118 168Z");
/** La zapatilla, más corta que el ruedo del pantalón. */
const short = (d: string) => move(d, (x, y) => [92 + (x - 92) * 0.84, y]);
const SHOE = short("M53 316C53 304 62 298 75 297L102 299C109 303 112 310 112 318L112 326L53 326Z");
/** De pie, el peso va en una pierna y la otra se abre: los pies no son un espejo. */
const STEP = [9, 22] as const;

/** Atrás, la campera sigue: una cola partida que el viento abre hacia un lado. Lo que se ve es el forro, del color de su ropa. */
const TAIL = "M78 156L60 196L42 232L26 256L46 252L58 268L84 236L121 194L154 232L178 268L192 250L230 254L208 226L186 192L165 156Z";
/** La falda larga: abajo salen las mismas zapatillas. */
const SKIRT: SkirtCut = { waist: [88, 154, 168], hem: [50, 192, 298], sag: 6 };
/** Con falda los pies van juntos. */
const TOGETHER = [6, -6] as const;

/** Entre una pierna y la otra pasa la luz. */
const knees = (d: string) => move(d, (x, y) => [86 + (x - 86) * (y > 208 ? 0.7 : 0.84), y]);
/** Sentada, la cola de la campera se abre detrás de las ruedas. */
const TAIL_SEATED = "M78 158L30 200L8 250L-12 292L18 286L40 306L76 262L121 240L166 262L202 306L224 286L254 292L234 250L212 200L165 158Z";
/** Sentada: los muslos vienen hacia adelante y las rodillas quedan en primer plano. */
const SEAT_LEG = knees("M88 170C66 172 50 186 50 204C50 217 56 225 64 229L70 288L64 297L70 304L88 307L106 303L110 296L107 288L110 226C118 222 122 212 122 202L122 170Z");
const WHEEL = "M50 190C62 190 66 224 60 262C55 300 45 326 35 326C24 326 19 298 23 260C28 220 38 190 50 190Z";
/** Los rayos: tres varas que cruzan la rueda inclinada de aro a aro, y el eje. Pocos y gruesos, así de chicos no se cortan. */
const SPOKES = "M46.8 210 37.2 306M33.6 240 50.4 276M50.8 232 33.2 284";
const HUB = "M42 247.4C45.2 247.4 47.2 252 47.2 258S45.2 268.6 42 268.6 36.8 264 36.8 258 38.8 247.4 42 247.4Z";
const WHEEL_IN = carve(WHEEL, [42, 258], 0.6, 0.84);

const NECK = "M108 54L133 54L136 88L122 100L105 88Z";
/** La cara, en el papel de esta cabeza. */
const FACE_AT: Spot = { k: 0.96, x: 5.3, y: 6.5 };

const AFRO = cloud(120.5, 24, 37, 29, 11);
const FRINGE = "M96 40C91 32 92 24 97 20C98 12 106 8 112 10C117 5 127 5 131 10C138 8 145 14 145 21C150 26 149 34 144 40C143 34 141 30 139 28C135 31 130 29 128 25C123 29 117 28 114 24C111 29 106 30 102 27C100 31 98 35 96 40Z";
const BUN = "M120-14C130-14 136-8 135 0L130 7L110 7L105 0C104-8 110-14 120-14Z";
/** Del lado de la credencial el pelo pasa por atrás del hombro: si no, la tapa. */
const LONG = "M98 12C82 30 88 54 80 72C76 82 78 90 86 97L104 100L137 114L154 137C167 122 173 104 167 86C156 56 160 30 143 12Z";
const LOCK_L = "M101 22C94 36 97 48 93 60C89 72 89 82 94 92C100 84 104 74 103 64C101 54 100 42 106 30Z";
const LOCK_R = "M141 22C147 38 143 54 150 74C156 92 157 108 149 124C141 110 137 94 139 76C141 58 142 44 137 30Z";
const CAP = "M97 40C92 13 104 0 121 0C139 0 150 13 145 40L139 26C133 21 127 16 122 11C116 18 108 23 102 28Z";
const VEIL = "M120 1C99 1 91 16 92 36C93 54 86 66 72 80C82 102 104 114 121 114C140 114 160 102 170 80C155 66 148 54 149 36C150 16 141 1 120 1Z";
const VEIL_HOLE = "M120.5 13C106 13 99 23 99 37C99 52 109 63 120.5 65.5C132 63 142 52 142 37C142 23 135 13 120.5 13Z";
const CHULLO = "M95 32C91 13 103 1 121 0C139 1 150 13 147 32L155 56L149 72L145 58L143 30C130 25 111 25 98 30L96 58L92 72L85 56Z";
const POMPOM = cloud(121, -5, 8, 7, 7);
const SHORT = "M96 38L96 20C97 8 104 1 113-2L117-8L126-3L136-6L140 2C147 7 149 18 146 28L144 40L139 30L137 20L129 23L122 17L113 24L106 20L101 29Z";

/** Una trenza: gajos que se cruzan, cada vez más chicos. */
const BRAID = "M100 40L91 52L95 60L86 71L91 81L81 93L86 103L77 114L83 124L75 136L81 146L78 158L89 156L90 145L96 135L92 126L100 114L96 105L104 93L100 82L106 71L102 60L107 50Z";

const BRAID_KNOTS = "M95 60L106 52L101 64ZM91 81L105 72L99 85ZM86 103L103 94L96 107ZM83 124L99 115L91 128Z";
const BRAID_TIE = "M79 139L93 137L92 144L80 146Z";
/** La que se ve entera nace detrás de la oreja, por debajo del pelo, y recién sobre el hombro viene para adelante: nunca pisa la cara. */
const onShoulder = (d: string) => move(mirror(d), (x, y) => [x + 11 - Math.max(0, y - 70) * 0.09, y + 8]);
const BRAID_FRONT = onShoulder(BRAID);
/** Por atrás de la cara, el pelo junta las dos. */
const NAPE = "M95 26L145 26L153 44L160 58L150 66L138 74L102 74L92 66L88 46Z";
/** La del lado de la credencial cae por atrás del hombro. */
const BRAID_BACK = move(BRAID, (x, y) => [x - 6, y + 4]);

/** Lo que cada cabeza le agrega a la silueta. */
const HEAD_SHAPES: Record<HairStyle, readonly string[]> = {
  short: [SHORT], curls: [AFRO], long: [LONG, CAP], bun: [BUN, CAP], braids: [CAP, NAPE, BRAID_BACK, BRAID_FRONT], hat: [], headscarf: [VEIL], chullo: [CHULLO, POMPOM],
};

/** Debajo de un sombrero o de un gorro, la nuca del pelo largo termina escondida en el ala. */
const LONG_UNDER = tuck(LONG, 26);
const UNDER_SHAPES = { ear: [settle(EAR_HAIR, FACE_AT)], long: [LONG_UNDER, LOCK_L, LOCK_R], braids: [NAPE, BRAID_BACK, BRAID_FRONT] };
const FLOWERS: Partial<Record<HairStyle, readonly [x: number, y: number]>> = { long: [100, 24], braids: [100, 24], bun: [108, 1], curls: [92, 28], short: [99, 21], hat: [101, 14], chullo: [98, 25] };
/** El corte que lleva, a la vista o debajo del sombrero. */
const cutOf = ({ hair, under }: PersonLook) => under?.cut ?? hair;

/** El contorno entero, para el resplandor de atrás: todas las piezas grandes, una arriba de la otra. */
export function streetShape(look: PersonLook): string[] {
  const feet = (steps: readonly [number, number]) => [move(SHOE, (x, y) => [x + steps[0], y]), move(mirror(SHOE), (x, y) => [x + steps[1], y])];
  const legs = look.wheelchair ? [TAIL_SEATED, WHEEL, mirror(WHEEL), ...feet([0, 0]), SEAT_LEG, mirror(SEAT_LEG)] : look.skirt ? [TAIL, ...feet(TOGETHER), skirtShape(SKIRT)] : [TAIL, ...feet(STEP), PANTS_L, PANTS_R];
  const face = settle(faceShape(look) + (look.hair === "hat" ? SAO : ""), FACE_AT);
  return [...legs, HOOD, JACKET, look.wheelchair ? WHEEL_ARM : POCKET_ARM, SHOW_ARM, ...[face, ...HEAD_SHAPES[look.hair], ...(look.under ? UNDER_SHAPES[look.under.cut] : [])].map(tilt)];
}

// ------------------------------------------------------------------------------------------------------------------ Piezas

/** El forro es del color de su ropa de siempre. El de la negra, de oro. */
const innerOf = (look: PersonLook, paint: Paint) => (liningOf(look) === GOLDEN ? GOLDEN.mid : dusk(seen(look.top, 0.34), paint.lining));
/** Con la ropa que eligió va más encendido, y el pantalón del color de abajo. */
function paintOf(look: PersonLook, finish: HeroFinish): Paint {
  const [paint, lining, trousers] = [PAINT[finish], liningOf(look), trousersOf(look)];
  return { ...paint, ...(lining && { lining: 0.92 }), ...(trousers && { pants: { base: trousers.dark, plane: trousers.mid, deep: dusk(trousers.dark, 0.5) } }) };
}

/** La cola de la campera, abierta atrás de las piernas o de la silla. */
const Tail = ({ look, paint }: { look: PersonLook; paint: Paint }) => {
  const lining = innerOf(look, paint);
  return look.wheelchair ? (
    <>
      <Lit d={TAIL_SEATED} to={[121, 180]} fill={lining} paint={paint} rim={0.8} />
      <path d="M78 170L52 204L36 292L76 262L121 240L166 262L206 292L190 204L165 170Z" fill="#050408" opacity=".6" />
      <path d="M40 200L20 246L0 283L18 280L30 240ZM202 200L222 246L242 283L224 280L212 240Z" fill={lift(lining, 0.24)} />
    </>
  ) : (
    <>
      <Lit d={TAIL} to={[121, 170]} fill={lining} paint={paint} rim={0.9} />
      <path d="M78 170L66 204L58 260L84 232L121 194L154 228L180 262L172 206L160 170Z" fill="#050408" opacity=".62" />
      <path d="M62 202L48 232L36 251L46 247L58 226ZM186 200L204 228L220 249L206 245L192 226Z" fill={lift(lining, 0.24)} />
    </>
  );
};

/** Una prenda a contraluz: el filo, el resplandor y la tela. `to` es el lado que queda en sombra. */
const Lit = ({ d, to, fill, paint, rim = 1 }: { d: string; to: Anchor; fill: string; paint: Paint; rim?: number }) => (
  <>
    <path d={d} fill={paint.edge} />
    <path d={carve(d, to, 1 - 0.04 * rim, 1 - 0.015 * rim)} fill={paint.glow} />
    <path d={carve(d, to, 1 - 0.08 * rim, 1 - 0.031 * rim)} fill={fill} />
  </>
);

const Shoes = ({ paint, steps }: { paint: Paint; steps: readonly [number, number] }) => {
  const pair = (piece: string) => [short(piece), mirror(short(piece))].map((d, i) => move(d, (x, y) => [x + steps[i]!, y]));
  const both = (piece: string) => pair(piece).join("");
  return (
    <>
      {[SHOE, mirror(SHOE)].map((d, i) => <Lit key={d} d={move(d, (x, y) => [x + steps[i]!, y])} to={[(i ? 129 : 112) + steps[i]!, 326]} fill={paint.pants.deep} paint={paint} />)}
      <path d={both("M53 316L112 316L112 326L53 326Z")} fill={paint.sole} />
      <path d={both("M53 322L112 322L112 326L104 326L101 323L94 323L91 326L82 326L79 323L72 323L69 326L53 326Z")} fill={paint.metalDark} />
      <path d={both("M58 313C60 306 67 302 76 301L84 313Z")} fill={paint.pants.plane} />
    </>
  );
};

/** El pantalón ancho: cae derecho, se quiebra en la rodilla y se amontona sobre la zapatilla. */
const Pants = ({ paint }: { paint: Paint }) => (
  <>
    <Lit d={PANTS_R} to={[130, 316]} fill={paint.pants.base} paint={paint} />
    <Lit d={PANTS_L} to={[124, 316]} fill={paint.pants.base} paint={paint} />
    <path d={slender("M123.5 200L118 174L136 174L137.9 214L150.7 262L158.3 288L152.3 288C147.7 262 136.7 232 123.5 200Z")} fill={paint.pants.deep} />
    <path d={slender("M96 176L105.5 204L95.5 244L93.7 288L85.8 292L85.5 244Z")} fill={paint.pants.plane} />
    <path d={slender("M146.5 180L164.9 224L173.9 254L187.3 288L174.5 280L163.1 246Z")} fill={paint.pants.plane} />
    <path d={slender("M73.5 286L94 296L113.8 291L110.2 298L92.5 304L68.1 297ZM195 285L178.1 296L154.6 291L159.4 299L180.9 304L202 295Z")} fill={paint.pants.plane} />
    <path d={slender("M70.2 299L92.5 306L112.2 300L114.5 305L92.8 310L66.5 304ZM200.3 298L181.1 306L158.5 300L156 305L181.5 310L206.7 302Z")} fill={paint.pants.deep} />
  </>
);

/** La silla, como un trono: las dos ruedas inclinadas con sus rayos de metal, los muslos que vienen hacia adelante y las rodillas abiertas. */
const Seated = ({ paint }: { paint: Paint }) => (
  <>
    {[WHEEL, mirror(WHEEL)].map((d, i) => <Lit key={d} d={d} to={i ? [194, 300] : [47, 300]} fill={paint.pants.deep} paint={paint} rim={2.6} />)}
    <path fillRule="evenodd" d={sides(WHEEL_IN + carve(WHEEL_IN, [42, 258], 0.7, 0.92))} fill={paint.wheel} />
    <path d={sides(SPOKES + HUB)} fill={paint.wheel} stroke={paint.wheel} strokeWidth="2.8" />
    <path d="M96 170L145 170L150 214L136 224L121 218L105 224L91 214Z" fill={paint.under} />
    <path d="M78 298L163 298L160 304L81 304Z" fill={paint.metalDark} />
    <Shoes paint={paint} steps={[0, 0]} />
    {[SEAT_LEG, mirror(SEAT_LEG)].map((d, i) => <Lit key={d} d={d} to={i ? [126, 308] : [115, 308]} fill={paint.pants.base} paint={paint} />)}
    <path d={sides(knees("M92 174L66 181L56 198L62 212L86 213L78 196Z"))} fill={paint.pants.plane} />
    <path d={sides(knees("M62 212L98 215L114 203L109 226L108 248L70 258L66 228Z"))} fill={paint.pants.deep} />
    <path d={sides(knees("M74 262L88 257L89 290L80 293ZM68 298L88 302L106 298L106 302L88 305L70 303Z"))} fill={paint.pants.plane} />
  </>
);

const Jacket = ({ look, paint }: { look: PersonLook; paint: Paint }) => (
  <>
    <Lit d={JACKET} to={[132, 176]} fill={paint.jacket.base} paint={paint} rim={0.8} />
    <path d={OPENING} fill={innerOf(look, paint)} />
    <path d="M121 88L135 88L140 174L126 174Z" fill={paint.under} opacity=".6" />
    <path d={slim("M146 96L160 88L166 118L163 154L141 159Z")} fill={paint.jacket.plane} />
    <path d={slim("M160 88L172 92L170 138L168 158L163 154L166 118Z")} fill={paint.jacket.deep} />
    <path d={slim("M72 158L104 162L103 172L85 172L74 163ZM137 162L169 157L167 163L157 172L139 172Z")} fill={paint.jacket.deep} />
    <path d="M107 98L110 98L105 173L101 173ZM132 98L135 98L140 173L136 173Z" fill={paint.metal} />
    <path d={slim("M73 156L104 160L104 162L73 158ZM137 160L168 155L168 157L137 162Z")} fill={paint.metal} />
  </>
);

const RightArm = ({ look, paint }: { look: PersonLook; paint: Paint }) => (
  <>
    {look.wheelchair ? (
      <>
        <path d="M184 194L206 196L207 207L201 215L188 214L183 205Z" fill={dusk(look.skin, 0.62)} />
        <path d="M185 194L196 195L195 212L188 213L184 205Z" fill={dusk(look.skin, 0.95)} />
      </>
    ) : (
      <path d="M154 166L164 160L172 178L160 184Z" fill={dusk(look.skin, 0.8)} />
    )}
    <Lit d={look.wheelchair ? WHEEL_ARM : POCKET_ARM} to={look.wheelchair ? [172, 192] : [160, 172]} fill={paint.jacket.base} paint={paint} rim={1.5} />
    <path d={slim("M168 84L186 90L191 106L203 134L190 124L178 104Z")} fill={paint.jacket.plane} />
    <path d={slim("M162 78L180 78.5L190 84L194 95L183 86Z")} fill={paint.shine} />
    <path d={slim("M160 86L176 108L190 140L183 146L164 112Z")} fill={paint.jacket.deep} />
    {!look.wheelchair && <path d={slim("M206 146L198 158L176 176L164 172L186 150Z")} fill={paint.jacket.plane} />}
    {look.wheelchair ? <path d="M185.5 186L208 187.5L207 192L185.2 190.5Z" fill={paint.metal} /> : <path d="M164 164L176 178L173 181L161 167Z" fill={paint.metal} />}
  </>
);

/** Su credencial: cuelga de la cadena, la sostiene ella y es lo único que brilla de cerca. */
const Pass = ({ look, paint }: { look: PersonLook; paint: Paint }) => (
  <>
    <path d="M85 131L95 124L112 128L110 142L96 154Z" fill={dusk(look.skin, 0.6)} />
    <path d="M106 80C102 84 98 88 98 94M139 80C134 88 114 90 101 94" fill="none" stroke={paint.metalDark} strokeWidth="5" />
    <path d="M106 80C102 84 98 88 98 94M139 80C134 88 114 90 101 94" fill="none" stroke={paint.metal} strokeWidth="3" strokeDasharray="4 1.6" />
    <g transform="translate(101 116) rotate(-9)">
      <rect x="-27" y="-34" width="54" height="68" rx="11" fill={paint.metal} opacity=".24" />
      <rect x="-21" y="-28" width="42" height="56" rx="5" fill={paint.metal} />
      <rect x="-18" y="-25" width="36" height="50" rx="3" fill={paint.card} />
      <path d="M-6-21H6V-18H-6Z" fill={paint.ink} />
      <circle cy="1" r="14" fill={paint.ink} />
      <path d="M6.9-8.8L3.7 3.5L-3.7-1.5Z" fill={TIP} />
      <path d="M-6.9 10.8L3.7 3.5L-3.7-1.5Z" fill={paint.card} />
    </g>
    <path d="M85 146L89 133L99 126L106 129L102 138L98 154Z" fill={dusk(look.skin, 0.98)} />
    <path d="M85 146L93 141L100 146L98 154L92 157Z" fill={dusk(look.skin, 0.7)} />
  </>
);

const LeftArm = ({ paint }: { paint: Paint }) => (
  <>
    <Lit d={SHOW_ARM} to={[86, 160]} fill={paint.jacket.base} paint={paint} rim={1.4} />
    <path d={slim("M74 84L56 90L51 106L39 134L52 124L66 104Z")} fill={paint.jacket.plane} />
    <path d={slim("M84 78L62 78.5L51 84L46 98L59 86Z")} fill={paint.shine} />
    <path d={slim("M82 86L80 108L64 137L52 142L68 106Z")} fill={paint.jacket.deep} />
    <path d={slim("M29 150L40 162L62 163L92 150L94 153L62 166L38 165Z")} fill={paint.jacket.deep} />
    <path d={slim("M40 160L58 146L88 134L91 141L62 158Z")} fill={paint.jacket.plane} />
    <path d="M81 131L85 130L95 153L91 155Z" fill={paint.metal} />
  </>
);

/** La cara, con el filo del eclipse en el borde. */
const Head = ({ look, paint }: { look: PersonLook; paint: Paint }) => (
  <g transform={spotted(FACE_AT)}>
    <path d={faceShape(look)} fill={paint.edge} stroke={paint.edge} strokeWidth="2.6" />
    <Face look={look} rim={paint.edge} />
  </g>
);

/** Lo que va atrás de la cara. */
function HairBehind({ look, paint }: { look: PersonLook; paint: Paint }) {
  const { hair, hairColor, under } = look;
  const [cut, color] = [cutOf(look), under?.color ?? hairColor];
  if (cut === "long") return <Lit d={under ? LONG_UNDER : LONG} to={[120, 110]} fill={shade(color, 0.6)} paint={paint} />;
  if (cut === "braids") return (
    <>
      <path d={NAPE} fill={shade(color, 0.6)} stroke={paint.edge} strokeWidth="1.8" strokeLinejoin="round" />
      <Lit d={BRAID_FRONT} to={[160, 108]} fill={color} paint={paint} rim={1.5} />
      <path d={onShoulder(BRAID_KNOTS)} fill={lift(color, 0.3)} />
      <path d={onShoulder(BRAID_TIE)} fill={GOLD} />
    </>
  );
  if (hair === "curls") return <Lit d={AFRO} to={[120, 40]} fill={hairColor} paint={paint} rim={1.3} />;
  if (hair === "bun") return <Lit d={BUN} to={[120, 8]} fill={hairColor} paint={paint} rim={2} />;
  return null;
}

/** Los dos mechones del pelo largo que caen por delante. */
const Locks = ({ color }: { color: string }) => (
  <>
    <path d={LOCK_L + LOCK_R} fill={color} />
    <path d="M100 40L96 70L89 92L92 74L97 54Z" fill={lift(color, 0.2)} />
    <path d="M142 46L148 76L152 100L144 84Z" fill={shade(color, 0.62)} />
  </>
);

/** Lo que va adelante: peinado o sombrero, con su color. Dos planos por cabeza: el de luz y el de sombra. */
function Hair({ look: { hair, hairColor, under, brim }, paint }: { look: PersonLook; paint: Paint }) {
  const [light, dark] = [lift(hairColor, 0.2), shade(hairColor, 0.62)];
  const lit = (d: string, rim = 1.2, to: Anchor = [130, 42]) => <Lit d={d} to={to} fill={hairColor} paint={paint} rim={rim} />;
  const cap = <path d="M108 7L121 3L112 13L102 22Z" fill={light} />;
  switch (hair) {
    case "short":
      return <>{lit(SHORT)}<path d="M103 12L114 2L111 14L104 19ZM120 0L127 1L124 14L119 15Z" fill={light} /><path d="M132 2L142 10L143 32L138 20L130 21Z" fill={dark} /></>;
    case "curls":
      return <><path d={FRINGE} fill={dark} /><path d={cloud(104, 8, 8, 6, 6) + cloud(92, 24, 6, 6, 6) + cloud(121, 2, 7, 5, 6)} fill={light} /><path d={cloud(145, 34, 7, 8, 6) + cloud(140, 14, 7, 6, 6)} fill={dark} /></>;
    case "long":
      return <>{lit(CAP)}{cap}<Locks color={hairColor} /></>;
    case "bun":
      return <>{lit(CAP)}{cap}<path d="M112-9L120-11L114 2L109-1Z" fill={light} /><path d="M99 36L97 54L101 62L102 44ZM143 36L144 54L141 60L140 44Z" fill={dark} /></>;
    case "braids":
      return <>{lit(CAP)}{cap}</>;
    case "hat":
      return <g transform={spotted(FACE_AT)}><SaoHat color={hairColor} rim={paint.edge} hair={under?.color ?? brim} /></g>;
    case "headscarf":
      return (
        <>
          <path fillRule="evenodd" d={VEIL + VEIL_HOLE} fill={paint.edge} />
          <path fillRule="evenodd" d={carve(VEIL, [120, 100], 0.955, 0.98) + VEIL_HOLE} fill={paint.glow} />
          <path fillRule="evenodd" d={carve(VEIL, [120, 100], 0.915, 0.962) + VEIL_HOLE} fill={hairColor} />
          <path d="M104 58L120 67L137 58L143 74L128 84L104 80L98 72Z" fill={dark} />
          <path d="M97 24L93 40L95 58L84 80L98 88L106 74L98 52ZM124 70L146 66L158 84L140 98L116 104Z" fill={light} />
          <path d="M143 26L146 54L160 80L148 72L141 58Z" fill={dark} />
        </>
      );
    case "chullo":
      return (
        <>
          <path d="M94 70L91 104M148 70L151 104" stroke={GOLD} strokeWidth="3" />
          <path d="M91 100L95 114L86 114ZM151 100L156 114L147 114Z" fill={hairColor} />
          {lit(CHULLO)}
          <path d="M96.5 21C110 16 132 16 145.5 21L146 27C132 21.5 110 21.5 95.5 27ZM99 12C112 8 130 8 143 12L144.5 15C130 11 112 11 97.5 15Z" fill={GOLD} />
          <path d="M140 34L147 34L153 56L148 69L143 57Z" fill={dark} />
          <Lit d={POMPOM} to={[121, 0]} fill={GOLD} paint={paint} rim={2} />
        </>
      );
  }
}

export function Street({ look: person, finish }: HeroProps): ReactNode {
  const look = groomed(person);
  const paint = paintOf(look, finish);
  const { hair, under, wheelchair, skirt } = look;
  const flower = look.flower && FLOWERS[hair];
  return (
    <>
      <g className="hero-wind"><Tail look={look} paint={paint} /></g>
      {wheelchair ? <Seated paint={paint} /> : <Shoes paint={paint} steps={skirt ? TOGETHER : STEP} />}
      {skirt && <Skirt cut={SKIRT} color={dusk(seen(look.bottom, 0.34), finish === "black" ? 0.9 : 1)} rim={finish === "chrome" ? paint.edge : paint.glow} edge={paint.metal} />}
      {!wheelchair && !skirt && <Pants paint={paint} />}
      <g className="hero-breath">
        {cutOf(look) === "braids" && <g transform={tilted}><Lit d={BRAID_BACK} to={[95, 100]} fill={under?.color ?? look.hairColor} paint={paint} rim={1.5} /></g>}
        <Lit d={HOOD} to={[120, 90]} fill={paint.jacket.base} paint={paint} />
        <Jacket look={look} paint={paint} />
        <RightArm look={look} paint={paint} />
        <LeftArm paint={paint} />
        <path d={LINING} fill={innerOf(look, paint)} />
        {[COLLAR, mirror(COLLAR)].map((d, i) => <Lit key={d} d={d} to={i ? [146, 110] : [95, 110]} fill={paint.jacket.plane} paint={paint} rim={1.6} />)}
        <g transform={tilted}>
          <HairBehind look={look} paint={paint} />
          <path d={NECK} fill={dusk(look.skin, 0.55)} />
          <Head look={look} paint={paint} />
          {under?.cut === "ear" && <g transform={spotted(FACE_AT)}><EarHair color={under.color} rim={paint.edge} /></g>}
          {under?.cut === "long" && <Locks color={under.color} />}
          <Hair look={look} paint={paint} />
          <g transform={spotted(FACE_AT)}><Hoops look={look} /></g>
          {flower && <Flower x={flower[0]} y={flower[1]} r={8.5} />}
        </g>
        <Pass look={look} paint={paint} />
      </g>
    </>
  );
}
