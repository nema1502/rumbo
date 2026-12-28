// La imagen para compartir: 1080 por 1920, armada en el celular con lo mismo que se ve en la pantalla. No lleva el QR, ni el enlace
// de la credencial, ni nada que sirva para entrar.
import { ARO, BOX, TIP_COLOR, draw } from "@/components/marca/aro.ts";
import type { Dress } from "./finish.ts";
import type { GlowPaint } from "./glow.ts";
import { CARD, ISLE, NUMBER_Y, PERSON, eventOnCard, nameOnPlate, numberSize } from "./layout.ts";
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
export const WIDE = 390;
const DENSITY = STORY.width / WIDE;
export const TALL = STORY.height / DENSITY;
/** Entre lo que tapan arriba y abajo las aplicaciones donde se cuentan historias. */
export const SPOT = { x: WIDE / 2, y: 343, width: 282 };
export const UNIT = SPOT.width / CARD.width;
const [TOP, BOTTOM] = [SPOT.y - (CARD.height / 2) * UNIT, SPOT.y + (CARD.height / 2) * UNIT];
/** Lo que el aura se sale del dibujo de la persona, y las puntas de la rosa de la credencial. */
const [AURA_MARGIN, FRAME_MARGIN] = [56, 160];
const DISPLAY = '"Bricolage Grotesque", "Inter", sans-serif';
const TEXT = '"Inter", system-ui, sans-serif';
const [INK, PAPER] = ["#0f1c2e", "#fff7ec"];

export type Pen = CanvasRenderingContext2D;

/** Parte un nombre en dos renglones parejos, si no entra en uno. */
function balanced(pen: Pen, text: string, most: number): string[] {
  const words = text.split(" ");
  if (words.length === 1 || pen.measureText(text).width <= most) return [text];
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const widest = (lines: string[]) => Math.max(...lines.map((line) => pen.measureText(line).width));
  return splits.sort((a, b) => widest(a) - widest(b))[0]!;
}

/** El arte de la credencial, en su lugar. */
export function placeArt(pen: Pen, { art, bleed }: ReturnType<GlowPaint["at"]>): void {
  pen.drawImage(art, SPOT.x - SPOT.width / 2 - bleed, TOP - bleed, SPOT.width + 2 * bleed, BOTTOM - TOP + 2 * bleed);
}

/** Con la luz de la placa de video. */
function paintLit(pen: Pen, paint: GlowPaint): void {
  const lit = paint.at({ width: WIDE, height: TALL, density: DENSITY }, SPOT);
  pen.drawImage(lit.aura, 0, 0, WIDE, TALL);
  placeArt(pen, lit);
  paint.restore();
}

/** Sin ella: el mismo marco y la misma isla, planos. */
async function paintFlat(pen: Pen, root: HTMLElement, { sky, stamp }: Dress, number: string): Promise<void> {
  pen.fillStyle = sky[0];
  pen.fillRect(0, 0, WIDE, TALL);
  const frame = root.querySelector<SVGSVGElement>(".glow-frame")!;
  const box = withMargin(frame, FRAME_MARGIN);
  const [w, h] = [box.width * UNIT, box.height * UNIT];
  pen.drawImage(await pictureOf(frame, w * DENSITY, box), SPOT.x - w / 2, SPOT.y - h / 2, w, h);
  const ground = await pictureOf(root.querySelector<SVGSVGElement>(".glow-ground")!, SPOT.width * DENSITY);
  pen.drawImage(ground, SPOT.x - SPOT.width / 2, TOP, SPOT.width, BOTTOM - TOP);
  const isle = await pictureOf(root.querySelector<SVGSVGElement>(".glow-isle[data-worn] svg")!, ISLE.width * UNIT * DENSITY);
  pen.drawImage(isle, SPOT.x + ISLE.x * UNIT, SPOT.y + ISLE.y * UNIT, ISLE.width * UNIT, ISLE.height * UNIT);
  pen.font = `800 ${numberSize(number.length) * UNIT}px ${DISPLAY}`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = stamp[1];
  pen.fillText(number, SPOT.x, SPOT.y + NUMBER_Y * UNIT);
  pen.textBaseline = "alphabetic";
}

/** La persona como está en ese instante, lista para ponerla en su lugar. */
export async function personNow(person: SVGSVGElement, density: number): Promise<(pen: Pen) => void> {
  const box = withMargin(person, AURA_MARGIN);
  const scale = (PERSON.width * UNIT) / person.viewBox.baseVal.width;
  const [width, height] = [box.width * scale, box.height * scale];
  const picture = await createImageBitmap(await pictureOf(person, width * density, box));
  // Los pies del dibujo van en y = 326, contados desde su propio papel.
  return (pen) => pen.drawImage(picture, SPOT.x - width / 2, SPOT.y + PERSON.feet * UNIT - (326 - box.y) * scale, width, height);
}
export const personIn = (root: HTMLElement): SVGSVGElement => root.querySelector<SVGSVGElement>(".glow-person svg")!;

/** Lo que se lee sobre el arcoíris, con su borde. */
export function writeWords(pen: Pen, { ink, edge }: Dress, words: StoryWords): void {
  const write = (text: string, x: number, y: number, font: string, align: CanvasTextAlign) => {
    [pen.font, pen.textAlign, pen.lineWidth, pen.lineJoin] = [font, align, 5, "round"];
    [pen.strokeStyle, pen.fillStyle] = [edge, ink];
    pen.strokeText(text, x, y);
    pen.fillText(text, x, y);
  };
  const [left, right] = [SPOT.x - SPOT.width / 2 + 18, SPOT.x + SPOT.width / 2 - 18];
  const title = `800 21px ${DISPLAY}`;
  pen.font = title;
  const { lines, size } = eventOnCard(words.event);
  const px = (size / 22) * 21;
  if (lines.length > 2) lines.forEach((line, i) => write(line, left, TOP + 34 + i * px * 1.07, `800 ${px}px ${DISPLAY}`, "left"));
  else balanced(pen, words.event, 158).forEach((line, i) => write(line, left, TOP + 36 + i * 22.5, title, "left"));
  write(words.time, right, TOP + 57, title, "right");
  write(words.date, right, TOP + 33, `700 14.5px ${TEXT}`, "right");
  if (words.number) write(words.lead, SPOT.x, TOP + 102, `800 23px ${DISPLAY}`, "center");
}

/** El nombre, sobre su papel, a caballo del borde. */
export function writeName(pen: Pen, { tag }: Dress, { name, role }: StoryWords): void {
  const { lines, size } = nameOnPlate(name);
  const px = size * UNIT;
  pen.font = `800 ${px}px ${DISPLAY}`;
  const width = Math.max(120, ...lines.map((line) => pen.measureText(line).width)) + 40;
  const height = 24 + lines.length * px * 1.02 + (role ? 18 : 0);
  const top = BOTTOM + 24 - height;
  [pen.fillStyle, pen.strokeStyle, pen.lineWidth] = [tag.paper, tag.line, 1.5];
  pen.beginPath();
  pen.roundRect(SPOT.x - width / 2, top, width, height, 17);
  pen.fill();
  pen.stroke();
  pen.fillStyle = tag.ink;
  pen.textAlign = "center";
  lines.forEach((line, i) => pen.fillText(line, SPOT.x, top + 12 + px * (0.82 + i * 1.02)));
  if (!role) return;
  pen.font = `700 13px ${TEXT}`;
  pen.fillText(role, SPOT.x, top + height - 12);
}

/** El logo del pie, con el lugar que lo separa de la dirección, y a qué altura va ese renglón. */
const [LOGO, GAP, FOOT] = [30, 6, 652];
/** El tamaño de la dirección, y el lugar que tiene: una larga va más chica, y entera. */
const [ADDRESS, ADDRESS_ROOM] = [16, WIDE - 60 - LOGO - GAP];

/** De dónde salió, para quien la recibe: la marca y la dirección, abajo de todo. */
export function writeSource(pen: Pen, { sky, light }: Dress): void {
  const ink = light === "night" ? PAPER : INK;
  [pen.font, pen.textAlign, pen.lineJoin] = [`700 ${ADDRESS}px ${TEXT}`, "left", "round"];
  const wide = pen.measureText(location.host).width;
  const scale = Math.min(1, ADDRESS_ROOM / wide);
  pen.font = `700 ${ADDRESS * scale}px ${TEXT}`;
  const left = SPOT.x - (LOGO + GAP + wide * scale) / 2;
  // Atrás pasan los rayos del aura: las letras los apartan con el color del cielo
  [pen.strokeStyle, pen.lineWidth, pen.fillStyle] = [sky[0], 6, ink];
  pen.strokeText(location.host, left + LOGO + GAP, FOOT);
  pen.fillText(location.host, left + LOGO + GAP, FOOT);
  const mark = draw(ARO);
  pen.save();
  pen.translate(left, FOOT - 21);
  pen.scale(LOGO / BOX, LOGO / BOX);
  for (const [trace, color] of [[mark.ink, ink], [mark.tip, light === "dusk" ? PAPER : TIP_COLOR]] as const) {
    pen.fillStyle = color;
    pen.fill(new Path2D(trace));
  }
  pen.restore();
}

export interface StoryOptions {
  /** El acabado que tiene puesto. */
  dress: Dress;
  words: StoryWords;
  /** La luz, si este celular pudo prenderla. */
  paint: GlowPaint | null;
}

/** `root` es la credencial del final, como está en la página (GlowCard.tsx). */
export async function paintStory(root: HTMLElement, { dress, words, paint }: StoryOptions): Promise<HTMLCanvasElement> {
  await Promise.all([document.fonts.load(`800 60px ${DISPLAY}`), document.fonts.load(`700 20px ${TEXT}`)]);
  const sheet = Object.assign(document.createElement("canvas"), STORY);
  const pen = sheet.getContext("2d")!;
  pen.scale(DENSITY, DENSITY);
  if (paint) paintLit(pen, paint);
  else await paintFlat(pen, root, dress, words.number);
  (await personNow(personIn(root), DENSITY))(pen);
  writeWords(pen, dress, words);
  writeName(pen, dress, words);
  writeSource(pen, dress);
  return sheet;
}

export const storyFile = (sheet: HTMLCanvasElement): Promise<File> =>
  new Promise((done, fail) => sheet.toBlob((blob) => (blob ? done(new File([blob], "rumbo.jpg", { type: "image/jpeg" })) : fail(new Error("blob"))), "image/jpeg", 0.92));
