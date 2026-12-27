// La imagen para compartir: 1080 por 1920, armada en el celular con lo mismo que se ve en la pantalla. No lleva el QR, ni el enlace
// de la credencial, ni nada que sirva para entrar.
import { ACCENTS } from "@/world/flat/palette.ts";
import type { WorldLook } from "@/world/types.ts";
import type { GlowPaint } from "./glow.ts";
import { CARD, ISLE, NUMBER_Y, PERSON, nameOnPlate, numberSize } from "./layout.ts";
import { pictureOf, withMargin } from "./picture.ts";

export const STORY = { width: 1080, height: 1920 } as const;

export interface StoryWords {
  event: string;
  /** "27 dic". */
  date: string;
  /** La hora en que entró. */
  time: string;
  /** "Conmigo somos", arriba del número: quien la manda habla en primera persona. */
  lead: string;
  /** El número de llegada. Vacío si no se sabe. */
  number: string;
  name: string;
  role?: string;
}

/** El papel se mide como un celular de 390 de ancho, así todo pesa lo mismo que en la pantalla. */
const WIDE = 390;
const DENSITY = STORY.width / WIDE;
const TALL = STORY.height / DENSITY;
/** Entre lo que tapan arriba y abajo las aplicaciones donde se cuentan historias. */
const SPOT = { x: WIDE / 2, y: 343, width: 282 };
const UNIT = SPOT.width / CARD.width;
const [TOP, BOTTOM] = [SPOT.y - (CARD.height / 2) * UNIT, SPOT.y + (CARD.height / 2) * UNIT];
/** Lo que el aura se sale del dibujo de la persona, y las puntas de la rosa de la credencial. */
const [AURA_MARGIN, FRAME_MARGIN] = [56, 160];
const DISPLAY = '"Bricolage Grotesque", "Inter", sans-serif';
const TEXT = '"Inter", system-ui, sans-serif';
const [INK, PAPER] = ["#0f1c2e", "#fff7ec"];

type Pen = CanvasRenderingContext2D;

/** Parte un nombre en dos renglones parejos, si no entra en uno. */
function balanced(pen: Pen, text: string, most: number): string[] {
  const words = text.split(" ");
  if (words.length === 1 || pen.measureText(text).width <= most) return [text];
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const widest = (lines: string[]) => Math.max(...lines.map((line) => pen.measureText(line).width));
  return splits.sort((a, b) => widest(a) - widest(b))[0]!;
}

/** Con la luz de la placa de video. */
function paintLit(pen: Pen, paint: GlowPaint): void {
  const { aura, art, bleed } = paint.at({ width: WIDE, height: TALL, density: DENSITY }, SPOT);
  pen.drawImage(aura, 0, 0, WIDE, TALL);
  pen.drawImage(art, SPOT.x - SPOT.width / 2 - bleed, TOP - bleed, SPOT.width + 2 * bleed, BOTTOM - TOP + 2 * bleed);
  paint.restore();
}

/** Sin ella: el mismo marco y la misma isla, planos. */
async function paintFlat(pen: Pen, root: HTMLElement, { accent }: WorldLook, sky: readonly string[], number: string): Promise<void> {
  const shades = ACCENTS[accent];
  pen.fillStyle = sky[0]!;
  pen.fillRect(0, 0, WIDE, TALL);
  const frame = root.querySelector<SVGSVGElement>(".glow-frame")!;
  const box = withMargin(frame, FRAME_MARGIN);
  const [w, h] = [box.width * UNIT, box.height * UNIT];
  pen.drawImage(await pictureOf(frame, w * DENSITY, box), SPOT.x - w / 2, SPOT.y - h / 2, w, h);
  pen.fillStyle = shades.accent[0];
  pen.beginPath();
  pen.roundRect(SPOT.x - SPOT.width / 2, TOP, SPOT.width, BOTTOM - TOP, CARD.round * UNIT);
  pen.fill();
  const isle = await pictureOf(root.querySelector<SVGSVGElement>(".glow-isle svg")!, ISLE.width * UNIT * DENSITY);
  pen.drawImage(isle, SPOT.x + ISLE.x * UNIT, SPOT.y + ISLE.y * UNIT, ISLE.width * UNIT, ISLE.height * UNIT);
  pen.font = `800 ${numberSize(number.length) * UNIT}px ${DISPLAY}`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = accent === "yellow" ? INK : "#f5c451";
  pen.fillText(number, SPOT.x, SPOT.y + NUMBER_Y * UNIT);
  pen.textBaseline = "alphabetic";
}

async function paintPerson(pen: Pen, root: HTMLElement): Promise<void> {
  const person = root.querySelector<SVGSVGElement>(".glow-person svg");
  if (!person) return;
  const box = withMargin(person, AURA_MARGIN);
  const scale = (PERSON.width * UNIT) / person.viewBox.baseVal.width;
  const picture = await pictureOf(person, box.width * scale * DENSITY, box);
  // Los pies del dibujo van en y = 326, contados desde su propio papel.
  pen.drawImage(picture, SPOT.x - (box.width * scale) / 2, SPOT.y + PERSON.feet * UNIT - (326 - box.y) * scale, box.width * scale, box.height * scale);
}

/** Lo que se lee, con un borde del tono más hondo, como una calcomanía: atrás pasa el arcoíris entero. */
function writeWords(pen: Pen, { accent }: WorldLook, words: StoryWords): void {
  const isInky = accent === "yellow";
  const [ink, outline] = isInky ? [INK, "#ffe3a0"] : [PAPER, ACCENTS[accent].accentDark[0]];
  const write = (text: string, x: number, y: number, font: string, align: CanvasTextAlign) => {
    [pen.font, pen.textAlign, pen.lineWidth, pen.lineJoin] = [font, align, 5, "round"];
    [pen.strokeStyle, pen.fillStyle] = [outline!, ink!];
    pen.strokeText(text, x, y);
    pen.fillText(text, x, y);
  };
  const [left, right] = [SPOT.x - SPOT.width / 2 + 18, SPOT.x + SPOT.width / 2 - 18];
  const title = `800 21px ${DISPLAY}`;
  pen.font = title;
  balanced(pen, words.event, 158).forEach((line, i) => write(line, left, TOP + 36 + i * 22.5, title, "left"));
  write(words.time, right, TOP + 57, title, "right");
  write(words.date, right, TOP + 33, `600 13.5px ${TEXT}`, "right");
  if (words.number) write(words.lead, SPOT.x, TOP + 102, `800 23px ${DISPLAY}`, "center");
}

/** El nombre, sobre su papel, a caballo del borde. */
function writeName(pen: Pen, { name, role }: StoryWords): void {
  const { lines, size } = nameOnPlate(name);
  const px = size * UNIT;
  pen.font = `800 ${px}px ${DISPLAY}`;
  const width = Math.max(120, ...lines.map((line) => pen.measureText(line).width)) + 40;
  const height = 24 + lines.length * px * 1.02 + (role ? 18 : 0);
  const top = BOTTOM + 24 - height;
  pen.fillStyle = PAPER;
  pen.beginPath();
  pen.roundRect(SPOT.x - width / 2, top, width, height, 17);
  pen.fill();
  pen.fillStyle = INK;
  pen.textAlign = "center";
  lines.forEach((line, i) => pen.fillText(line, SPOT.x, top + 12 + px * (0.82 + i * 1.02)));
  if (!role) return;
  pen.font = `700 13px ${TEXT}`;
  pen.fillText(role, SPOT.x, top + height - 12);
}

export interface StoryOptions {
  look: WorldLook;
  sky: readonly string[];
  words: StoryWords;
  /** La luz, si este celular pudo prenderla. */
  paint: GlowPaint | null;
}

/** `root` es la credencial del final, como está en la página (GlowCard.tsx). */
export async function paintStory(root: HTMLElement, { look, sky, words, paint }: StoryOptions): Promise<HTMLCanvasElement> {
  await Promise.all([document.fonts.load(`800 60px ${DISPLAY}`), document.fonts.load(`600 20px ${TEXT}`)]);
  const sheet = Object.assign(document.createElement("canvas"), STORY);
  const pen = sheet.getContext("2d")!;
  pen.scale(DENSITY, DENSITY);
  if (paint) paintLit(pen, paint);
  else await paintFlat(pen, root, look, sky, words.number);
  await paintPerson(pen, root);
  writeWords(pen, look, words);
  writeName(pen, words);
  return sheet;
}

export const storyFile = (sheet: HTMLCanvasElement): Promise<File> =>
  new Promise((done, fail) => sheet.toBlob((blob) => (blob ? done(new File([blob], "rumbo.jpg", { type: "image/jpeg" })) : fail(new Error("blob"))), "image/jpeg", 0.92));
