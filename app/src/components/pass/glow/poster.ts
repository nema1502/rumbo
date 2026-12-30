// El afiche de fin de año: lo que cada persona manda a las 00:05. Es el de una película, todo negro y oro: una puerta que se abre entre el 20
// y el 27, una sola luz que viene de atrás y, en el hueco, ella. No lleva el QR, ni el enlace de la credencial, ni dónde es la casa: nada que
// sirva para entrar.
//
// Va por capas, cada una ya pintada y con su lugar. A las doce el celular mueve esas mismas, sin pintar nada (pass/midnight), y acá se aplastan
// en una imagen. Es un lienzo de los de siempre, sin placa de video.
import { blend } from "@/components/scene/person/hero/kit.tsx";
import { emWidth } from "@/lib/em-width.ts";
import { luck } from "@/world/midnight-show.ts";
import { dressOf } from "./finish.ts";
import { pictureOf } from "./picture.ts";
import { STORY, WIDE, storyFile, writeSource, type Pen } from "./story.ts";

/** Todo se mide en estos píxeles, y el medio de la puerta es el del afiche. */
export const POSTER = STORY;
const MIDDLE = POSTER.width / 2;

const DISPLAY = '"Bricolage Grotesque", "Inter", sans-serif';
const TEXT = '"Inter", system-ui, sans-serif';
const [CREAM, SOFT_CREAM] = ["#fff7ec", "rgba(255, 247, 236, 0.76)"];
/** La luz en el borde de las cosas: su filo, y el oro que deja alrededor. */
const [LIT, GOLD] = ["#fff1bd", "#ffb52b"];

// ---------- La puerta ----------

type Stops = readonly (readonly [at: number, color: string])[];

/** Medio hueco: el medio de la puerta abierta mide el doble. */
export const GAP = 150;
/** Lo que hay del otro lado. Lo más claro queda atrás de la persona, a la altura de los hombros. */
export const BEYOND = { y: 540, stops: [[0, "#fffdf2"], [220, "#fff1bd"], [370, "#ffd56c"], [560, "#f39a24"], [900, "#c96f12"]] as Stops } as const;
/** Lo que se derrama sobre cada hoja, contado desde su canto, y el canto, que brilla. */
export const LEAF: Stops = [[0, "#f7a21f"], [26, "#c97a18"], [90, "#7a4710"], [180, "#2f1c05"], [300, "#000000"]];
export const EDGE = { width: 5, color: "#fff6d2", around: "rgba(255, 214, 120, 0.95)", blur: 26 } as const;
/** Lo que oscurece a todo lo de atrás: arriba la luz se pierde, y abajo se la come el piso. */
export const VEILS = {
  above: { from: 0, until: 460, stops: ["rgba(60, 16, 0, 0.3)", "rgba(60, 16, 0, 0)"] },
  below: { from: 860, until: 1200, stops: ["rgba(8, 3, 0, 0)", "rgba(8, 3, 0, 0.72)"] },
} as const;
/** El aire que queda entre la luz y quien mira. */
export const AIR = { y: 560, reach: 640, stops: ["rgba(255, 168, 66, 0.2)", "rgba(255, 150, 48, 0.07)", "rgba(255, 150, 48, 0)"] } as const;
/** Lo negro que sube desde el piso: arriba queda la persona, y encima se escribe. */
export const FLOOR = { from: 1000, until: 1190, stops: ["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.95)"] } as const;

function door(pen: Pen): void {
  const { width, height } = POSTER;
  const [far] = BEYOND.stops.at(-1)!;
  const beyond = pen.createRadialGradient(MIDDLE, BEYOND.y, 0, MIDDLE, BEYOND.y, far);
  for (const [at, color] of BEYOND.stops) beyond.addColorStop(at / far, color);
  pen.fillStyle = beyond;
  pen.fillRect(MIDDLE - GAP, 0, 2 * GAP, height);
  for (const side of [-1, 1] as const) {
    const edge = MIDDLE + side * GAP;
    const [last] = LEAF.at(-1)!;
    const spill = pen.createLinearGradient(edge, 0, edge + side * last, 0);
    for (const [at, color] of LEAF) spill.addColorStop(at / last, color);
    pen.fillStyle = spill;
    pen.fillRect(side < 0 ? 0 : edge, 0, width / 2 - GAP, height);
    pen.save();
    [pen.shadowColor, pen.shadowBlur, pen.fillStyle] = [EDGE.around, EDGE.blur, EDGE.color];
    pen.fillRect(edge - EDGE.width / 2, 0, EDGE.width, height);
    pen.restore();
  }
}

interface Veil {
  from: number;
  until: number;
  stops: readonly [string, string];
}
/** `last`: hasta dónde sigue el último color. */
function veil(pen: Pen, { from, until, stops }: Veil, last = until): void {
  const shade = pen.createLinearGradient(0, from, 0, until);
  stops.forEach((color, i) => shade.addColorStop(i, color));
  pen.fillStyle = shade;
  pen.fillRect(0, from, POSTER.width, last - from);
}

function air(pen: Pen): void {
  const haze = pen.createRadialGradient(MIDDLE, AIR.y, 0, MIDDLE, AIR.y, AIR.reach);
  AIR.stops.forEach((color, i) => haze.addColorStop(i / 2, color));
  pen.fillStyle = haze;
  pen.fillRect(0, 0, POSTER.width, AIR.y + AIR.reach);
}

// ---------- Las capas ----------

/** Una pieza ya pintada, y el lugar donde va. */
export interface Layer {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** `density`: lo que no tiene bordes finos se pinta más chico, y pesa menos. */
function sheet(x: number, y: number, width: number, height: number, density = 1): Layer & { pen: Pen } {
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.ceil(width * density), height: Math.ceil(height * density) });
  const pen = canvas.getContext("2d")!;
  pen.scale(density, density);
  pen.translate(-x, -y);
  return { canvas, x, y, width: canvas.width / density, height: canvas.height / density, pen };
}

/** Una parte de la persona: a contraluz, negra y con su filo, y a media luz, con su cara y su ropa. */
export interface Side {
  dark: Layer;
  lit: Layer;
}

export interface PosterLayers {
  sparks: Layer;
  /** Las cifras del año, de izquierda a derecha: de oro, y al blanco, como arden al prenderse. */
  digits: readonly { gold: Layer; hot: Layer }[];
  /** La ropa que mueve el viento, que va atrás, y a qué altura cuelga. */
  cloth: Side;
  hangs: number;
  /** El resto de la persona, y a qué altura pisa. */
  body: Side;
  feet: number;
  isSeated: boolean;
  /** El título, con su nombre arriba, y lo que se lee debajo. `glint` es el mismo título encandilado: en el celular le pasa un brillo por arriba. */
  title: Layer;
  glint: Layer;
  facts: Layer;
}

export interface PosterWords {
  /** "Beto Mejía", y lo que lo une al título: "en". */
  name: string;
  joins: string;
  /** El evento. */
  title: string;
  /** "Llegamos 15", con el número aparte. Null si no hay a quién contar. */
  together: { before: string; count: string; after: string } | null;
  /** "Basada en una noche real", o que es un ensayo. Vacío si no va. */
  credit: string;
  /** "Santa Cruz de la Sierra, 31 de diciembre de 2026": la ciudad, y nunca el lugar, que puede ser la casa de alguien. */
  where: string;
  year: number;
}

/** Entre una pieza y otra la página contesta: se la puede tocar mientras se pinta. */
const breathe = () => new Promise((done) => setTimeout(done));

// ---------- La persona ----------

/** De pie: cuántos píxeles mide cada punto de su papel, y a qué altura queda el de arriba. */
const STANDING = { scale: 3.7, top: 370 };
/** En su silla ocupa más ancho: va más chica, y pisa más arriba. */
const SEATED = { scale: 3, top: 222 };
/** En el papel: el medio, desde dónde cuelga la ropa y dónde pisa. */
const PAPER = { middle: 120, hangs: 150, feet: 326 };
/** Qué parte de su papel ocupa cada mitad, en cualquiera de las figuras, con lo que la luz se derrama alrededor: la ropa que vuela se sale. */
const ROOM = { cloth: { x: -50, y: 58, width: 358, height: 282 }, body: { x: -7, y: -30, width: 252, height: 366 } } as const;
/** El color con que la alumbra lo que rebota, de la cabeza a las rodillas: todo se vuelve de oro, y se apaga hacia abajo. */
const HALF_LIGHT: Stops = [[STANDING.top, "#cda470"], [600, "#a97e4c"], [1150, "#452d14"]];

/** Un dibujo, pintado entero de un color. */
function tinted(picture: CanvasImageSource, { x, y, width, height }: DOMRect, color: string): HTMLCanvasElement {
  const { canvas, pen } = sheet(x, y, width, height);
  pen.drawImage(picture, x, y, width, height);
  pen.globalCompositeOperation = "source-in";
  pen.fillStyle = color;
  pen.fillRect(x, y, width, height);
  return canvas;
}

/** Solo la sombra de un dibujo: es la manera de desenfocar que conocen todos los navegadores. */
function blurred(pen: Pen, picture: CanvasImageSource, { x, y, width, height }: DOMRect, color: string, blur: number, down = 0): void {
  const away = 4 * POSTER.width;
  pen.save();
  [pen.shadowColor, pen.shadowBlur, pen.shadowOffsetX, pen.shadowOffsetY] = [color, blur, away, down];
  pen.drawImage(picture, x - away, y, width, height);
  pen.restore();
}

/** El filo: la luz de atrás se le mete por los bordes. Le llega un poco de arriba, así que en los hombros entra más. */
function rim(shape: HTMLCanvasElement, box: DOMRect, color: string, wide: number, down: number): HTMLCanvasElement {
  const { canvas, pen } = sheet(box.x, box.y, box.width, box.height);
  blurred(pen, shape, box, "#000", wide, down);
  pen.globalCompositeOperation = "source-out";
  pen.drawImage(tinted(shape, box, color), box.x, box.y);
  return canvas;
}

async function sideOf(picture: CanvasImageSource, box: DOMRect, isBehind: boolean): Promise<Side> {
  const shape = tinted(picture, box, "#050409");
  const edges = sheet(box.x, box.y, box.width, box.height);
  edges.pen.globalAlpha = 0.9;
  edges.pen.drawImage(rim(shape, box, GOLD, 30, 9), box.x, box.y);
  edges.pen.globalAlpha = 1;
  edges.pen.drawImage(rim(shape, box, LIT, 7, 2), box.x, box.y);
  await breathe();

  const { pen: black, ...dark } = sheet(box.x, box.y, box.width, box.height);
  // Lo que la luz se derrama alrededor. La de lejos va solo atrás de todo: adelante de la ropa la taparía
  if (isBehind) blurred(black, shape, box, GOLD, 64);
  blurred(black, shape, box, LIT, 10);
  for (const part of [shape, edges.canvas]) black.drawImage(part, box.x, box.y);
  await breathe();

  const { pen, ...lit } = sheet(box.x, box.y, box.width, box.height);
  pen.drawImage(picture, box.x, box.y, box.width, box.height);
  pen.globalCompositeOperation = "multiply";
  const [[first], [last]] = [HALF_LIGHT[0]!, HALF_LIGHT.at(-1)!];
  const glow = pen.createLinearGradient(0, first, 0, last);
  for (const [at, color] of HALF_LIGHT) glow.addColorStop((at - first) / (last - first), color);
  pen.fillStyle = glow;
  pen.fillRect(box.x, box.y, box.width, box.height);
  // Eso pintó también lo de afuera: queda solo lo de adentro de su contorno
  pen.globalCompositeOperation = "destination-in";
  pen.drawImage(shape, box.x, box.y);
  pen.globalCompositeOperation = "source-over";
  pen.drawImage(edges.canvas, box.x, box.y);
  return { dark, lit };
}

/** Una mitad de su figura, sola: la ropa que mueve el viento, que a las doce vuela, o todo lo demás. */
async function halfOf(figure: SVGSVGElement, isCloth: boolean, isSeated: boolean): Promise<Side> {
  const half = figure.cloneNode(true) as SVGSVGElement;
  for (const glow of half.querySelectorAll(".hero-band, .hero-dusk, .hero-shadow")) glow.remove();
  const wind = half.querySelector(".hero-wind")!;
  // Lo que sobra se saca, y no se esconde: con menos movimiento, un cambio de estilo tarda en contarse
  for (const part of [...wind.parentElement!.children]) if ((part === wind) !== isCloth) part.remove();
  const { scale, top } = isSeated ? SEATED : STANDING;
  const { x, y, width, height } = ROOM[isCloth ? "cloth" : "body"];
  // En el mismo lugar, que no se ve: ahí toma los mismos colores
  figure.after(half);
  try {
    const picture = await pictureOf(half, width * scale, new DOMRect(x, y, width, height));
    return await sideOf(picture, new DOMRect(MIDDLE + (x - PAPER.middle) * scale, top + y * scale, width * scale, height * scale), isCloth);
  } finally {
    half.remove();
  }
}

// ---------- El año ----------

/** Las cifras van a los costados de la cabeza y por detrás de los hombros. `from`: cuánto las separa del borde. */
const DIGITS = { size: 350, base: 690, from: 46, room: 371 } as const;
/** Lo alta que es una cifra, y lo que se aprietan dos juntas, en partes de su cuerpo. */
const [TALL, TIGHT] = [0.71, 0.045];
/** El grueso de cada cifra. Se ve el canto que mira al hueco, y es donde más luz pega. */
const THICK = 15;
/** Lo que alumbran alrededor. */
const HALO = 70;
/** La cara se apaga hacia afuera: la luz está del otro lado. */
const AWAY: Stops = [[0, "#93683a"], [0.5, "#d3a660"], [1, "#fff4dc"]];

/** La letra, el espejo de oro y el negro de atrás son los de la credencial negra. */
const BLACK = dressOf("black", 15, "yellow");

function digitsOf(year: number): PosterLayers["digits"] {
  const { size, base, from, room } = DIGITS;
  const [top, font] = [base - size * TALL, `800 ${size}px ${DISPLAY}`];
  const { pen: ruler } = sheet(0, 0, 1, 1);
  ruler.font = font;
  const wide = (text: string) => ruler.measureText(text).width - TIGHT * size * (text.length - 1);

  return [...String(year)].map((digit, i) => {
    const isLeft = i < 2;
    const pair = String(year).slice(isLeft ? 0 : 2, isLeft ? 2 : 4);
    const x = (isLeft ? from : POSTER.width - from - wide(pair)) + (i % 2 === 0 ? 0 : wide(pair[0]!) - TIGHT * size);
    const box = [x - HALO, top - HALO, wide(digit) + 2 * HALO, size * TALL + 2 * HALO] as const;
    const paint = (isHot: boolean): Layer => {
      const { pen, ...layer } = sheet(...box);
      const write = (color: string, shift = 0) => ((pen.fillStyle = color), pen.fillText(digit, x + shift, base));
      pen.font = font;
      pen.save();
      [pen.shadowColor, pen.shadowBlur] = isHot ? [LIT, 64] : ["rgba(255, 170, 40, 0.55)", 50];
      write(GOLD);
      pen.restore();
      const toGap = isLeft ? 1 : -1;
      for (let step = THICK; step > 0; step--) write(isHot ? "#fff3cf" : blend("#d98f1f", "#fffbe2", step / THICK), toGap * step);

      const { pen: face, canvas } = sheet(...box);
      face.font = font;
      const metal = face.createLinearGradient(0, top, 0, base);
      for (const [at, color] of BLACK.mirror!) metal.addColorStop(at, color);
      face.fillStyle = isHot ? "#fff8e2" : metal;
      face.fillText(digit, x, base);
      if (!isHot) {
        const outer = isLeft ? from : POSTER.width - from;
        const dim = face.createLinearGradient(outer, 0, outer + toGap * room, 0);
        for (const [at, color] of AWAY) dim.addColorStop(at, color);
        face.globalCompositeOperation = "multiply";
        face.fillStyle = dim;
        face.fillRect(...box);
        face.globalCompositeOperation = "destination-in";
        face.fillText(digit, x, base);
      }
      pen.drawImage(canvas, layer.x, layer.y);
      return layer;
    };
    return { gold: paint(false), hot: paint(true) };
  });
}

// ---------- Lo que se lee ----------

/** Lo que mide de ancho cualquier renglón, como mucho. */
const LINE = 920;
/** El lugar del título, y hasta dónde puede crecer. */
const TITLE = { top: 1236, height: 332, most: 220, step: 0.9 } as const;
/** Los demás renglones, por su línea de base. */
const [NAME, TOGETHER, CREDIT, WHERE] = [1216, 1630, 1682, 1722];
/** La marca y la dirección, abajo de todo. */
const SOURCE = { y: 1812, size: 0.78 } as const;
/** `emWidth` cuenta las letras más apretadas de lo que van acá. */
const LOOSE = 0.012;

/** El título, entero y lo más grande que entre, en uno, dos o tres renglones. */
export function titleOf(title: string): { lines: string[]; size: number } {
  const wide = (line: string) => emWidth(line) + line.length * LOOSE;
  const cuts = (count: number, words: readonly string[]): string[][] =>
    count === 1 ? [[words.join(" ")]] : words.slice(1).flatMap((_, i) => cuts(count - 1, words.slice(i + 1)).map((lines) => [words.slice(0, i + 1).join(" "), ...lines]));
  const fits = [1, 2, 3].flatMap((count) =>
    cuts(count, title.trim().split(/\s+/)).map((lines) => {
      const widths = lines.map(wide);
      return { lines, size: Math.floor(Math.min(TITLE.most, LINE / Math.max(...widths), TITLE.height / (TITLE.step * count))), uneven: Math.max(...widths) - Math.min(...widths) };
    }),
  );
  const { lines, size } = fits.sort((a, b) => b.size - a.size || a.uneven - b.uneven)[0]!;
  return { lines, size };
}

interface Piece {
  text: string;
  color: string;
  size: number;
  /** Con la letra de los textos, y no con la de los títulos. */
  isPlain?: boolean;
}

/** Un renglón al medio, con cada parte en su letra. Si no entra, se achica entero. */
function writeLine(pen: Pen, base: number, pieces: readonly Piece[]): void {
  const measure = (by: number) =>
    pieces.map(({ text, size, isPlain }) => {
      pen.font = `${isPlain ? 600 : 800} ${size * by}px ${isPlain ? TEXT : DISPLAY}`;
      return { font: pen.font, width: pen.measureText(text).width };
    });
  const total = (all: readonly { width: number }[]) => all.reduce((sum, { width }) => sum + width, 0);
  const own = measure(Math.min(1, LINE / total(measure(1))));
  let x = MIDDLE - total(own) / 2;
  pieces.forEach(({ text, color }, i) => {
    [pen.font, pen.fillStyle] = [own[i]!.font, color];
    pen.fillText(text, x, base);
    x += own[i]!.width;
  });
}

function titleLayer({ name, joins, title }: PosterWords, isGlint = false): Layer {
  const { lines, size } = titleOf(title);
  const step = size * TITLE.step;
  const above = 80;
  const { pen, ...layer } = sheet(0, NAME - above, POSTER.width, TITLE.top + TITLE.height + 60 - NAME + above);
  if (!isGlint) writeLine(pen, NAME, [{ text: `${name} `, color: CREAM, size: 62 }, { text: joins, color: SOFT_CREAM, size: 40, isPlain: true }]);
  [pen.font, pen.textAlign] = [`800 ${size}px ${DISPLAY}`, "center"];
  if ("letterSpacing" in pen) pen.letterSpacing = `${-0.03 * size}px`;
  lines.forEach((line, i) => {
    const base = TITLE.top + (TITLE.height - step * lines.length) / 2 + size * 0.8 + i * step;
    // El espejo mide lo que una mayúscula, y lo que cuelga de una letra queda en sombra
    const metal = pen.createLinearGradient(0, base - size * 0.73, 0, base + size * 0.23);
    for (const [at, color] of BLACK.mirror!) metal.addColorStop(at * 0.77, color);
    for (const [at, color] of [[0.86, "#c2831d"], [1, "#8a5110"]] as const) metal.addColorStop(at, color);
    pen.fillStyle = isGlint ? "#fffdf2" : metal;
    pen.fillText(line, MIDDLE, base);
  });
  return layer;
}

/** Aparte del título: cuánta gente llegó se sabe recién a último momento, y esto se vuelve a escribir. */
export function factsLayer({ together, credit, where }: PosterWords): Layer {
  const above = 70;
  const { pen, ...layer } = sheet(0, TOGETHER - above, POSTER.width, WHERE + 24 - TOGETHER + above);
  if (together) writeLine(pen, TOGETHER, [{ text: together.before, color: CREAM, size: 46 }, { text: together.count, color: "#ffd27a", size: 66 }, { text: together.after, color: CREAM, size: 46 }]);
  for (const [base, text] of [[CREDIT, credit], [WHERE, where]] as const) if (text) writeLine(pen, base, [{ text, color: SOFT_CREAM, size: 30, isPlain: true }]);
  return layer;
}

// ---------- Todo junto ----------

/** Las brasas que flotan en la luz: siempre las mismas. */
function sparksLayer(): Layer {
  const { pen, ...layer } = sheet(0, 0, POSTER.width, FLOOR.until, 0.5);
  for (let i = 0; i < 90; i++) {
    const [x, y, size] = [MIDDLE + (luck(i) - 0.5) * 1000, luck(i + 200) * FLOOR.until, 1 + 4 * luck(i + 400) ** 4];
    pen.fillStyle = `rgba(255, 200, 104, ${0.15 + 0.6 * luck(i + 600) ** 2})`;
    pen.beginPath();
    pen.arc(x, y, size, 0, 2 * Math.PI);
    pen.fill();
  }
  return layer;
}

export interface PosterOptions {
  /** Su figura con el acabado negro (midnight/PosterFigure.tsx), en la página aunque no se vea. */
  figure: SVGSVGElement;
  isSeated: boolean;
  words: PosterWords;
}

export async function paintPoster({ figure, isSeated, words }: PosterOptions): Promise<PosterLayers> {
  await Promise.all([document.fonts.load(`800 60px ${DISPLAY}`), document.fonts.load(`600 30px ${TEXT}`)]);
  const cloth = await halfOf(figure, true, isSeated);
  const body = await halfOf(figure, false, isSeated);
  const { scale, top } = isSeated ? SEATED : STANDING;
  const digits = digitsOf(words.year);
  await breathe();
  return { cloth, body, hangs: top + PAPER.hangs * scale, feet: top + PAPER.feet * scale, isSeated, digits, sparks: sparksLayer(), title: titleLayer(words), glint: titleLayer(words, true), facts: factsLayer(words) };
}

/** Las capas, una arriba de la otra. */
export function flatten({ sparks, digits, cloth, body, title, facts }: PosterLayers): HTMLCanvasElement {
  const { canvas, pen } = sheet(0, 0, POSTER.width, POSTER.height);
  const put = ({ canvas, x, y, width, height }: Layer) => pen.drawImage(canvas, x, y, width, height);
  door(pen);
  veil(pen, VEILS.above);
  veil(pen, VEILS.below, POSTER.height);
  put(sparks);
  for (const { gold } of digits) put(gold);
  for (const { dark, lit } of [cloth, body]) (put(dark), put(lit));
  air(pen);
  veil(pen, FLOOR, POSTER.height);
  put(title);
  put(facts);
  // De dónde salió va como en la imagen de siempre, y más chico: acá manda el título
  pen.translate(MIDDLE, SOURCE.y);
  pen.scale((SOURCE.size * POSTER.width) / WIDE, (SOURCE.size * POSTER.width) / WIDE);
  pen.translate(-WIDE / 2, -(SOURCE.y * WIDE) / POSTER.width);
  writeSource(pen, BLACK);
  return canvas;
}

export const posterFile = (layers: PosterLayers): Promise<File> => storyFile(flatten(layers));
