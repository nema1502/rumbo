// La imagen para compartir: 1080 por 1920, armada en el celular con lo mismo que se ve en la pantalla. No lleva el QR, ni el enlace
// de la credencial, ni nada que sirva para entrar.
import { MEDAL, SILHOUETTE } from "@/components/badge/Medal.tsx";
import { ARO, BOX, TIP_COLOR, draw } from "@/components/marca/aro.ts";
import { roundBox } from "@/lib/round-box.ts";
import type { Dress } from "./finish.ts";
import type { GlowPaint } from "./glow.ts";
import { CARD, ISLE, SEAL, eventOnCard, nameOnPlate, numberSize, plateTop, standing } from "./layout.ts";
import type { Moment } from "./moments.ts";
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

/** El lugar de la credencial en el papel. */
export interface Spot {
  x: number;
  y: number;
  width: number;
  /** Cuánto mide acá un trescientosavo de su ancho. */
  unit: number;
  top: number;
  bottom: number;
}
/** Entre lo que tapan arriba y abajo las aplicaciones donde se cuentan historias. La negra va más chica: alrededor hace falta noche. */
export function spotOf({ finish }: Dress): Spot {
  const [y, width] = [343, finish === "black" ? 254 : 282];
  const unit = width / CARD.width;
  return { x: WIDE / 2, y, width, unit, top: y - (CARD.height / 2) * unit, bottom: y + (CARD.height / 2) * unit };
}
/** Lo que hay de lado a lado del eclipse a la altura de la frase, con su aire. */
const LEAD_ROOM = 136;
/** Las letras se midieron con la credencial de 282 de ancho. */
const LETTERS = 300 / 282;
/** Lo que se salen de su papel la ropa que vuela y el resplandor de la persona, y las puntas de la rosa de la credencial. */
const [HALO_MARGIN, FRAME_MARGIN] = [84, 160];
const DISPLAY = '"Bricolage Grotesque", "Inter", sans-serif';
const TEXT = '"Inter", system-ui, sans-serif';
const [INK, PAPER] = ["#0f1c2e", "#fff7ec"];

export type Pen = CanvasRenderingContext2D;

/** El arte de la credencial, en su lugar. */
export function placeArt(pen: Pen, { art, bleed }: ReturnType<GlowPaint["at"]>, { x, width, top, bottom }: Spot): void {
  pen.drawImage(art, x - width / 2 - bleed, top - bleed, width + 2 * bleed, bottom - top + 2 * bleed);
}

/** Con la luz de la placa de video. */
function paintLit(pen: Pen, paint: GlowPaint, spot: Spot): void {
  const lit = paint.at({ width: WIDE, height: TALL, density: DENSITY }, spot);
  pen.drawImage(lit.halo, 0, 0, WIDE, TALL);
  placeArt(pen, lit, spot);
  paint.restore();
}

/** En la negra, a cuánto del borde el resplandor ya es negro. */
const FALL = 44;

/** Sin ella: el mismo marco y la misma isla, planos. */
async function paintFlat(pen: Pen, root: HTMLElement, { finish, sky, stamp, mirror, middle }: Dress, number: string, { x, y, width, unit, top, bottom }: Spot): Promise<void> {
  pen.fillStyle = sky[0];
  pen.fillRect(0, 0, WIDE, TALL);
  const frame = root.querySelector<SVGSVGElement>(".glow-frame")!;
  const box = withMargin(frame, FRAME_MARGIN);
  const [w, h] = [box.width * unit, box.height * unit];
  pen.drawImage(await pictureOf(frame, w * DENSITY, box), x - w / 2, y - h / 2, w, h);
  if (finish === "black") for (const [x1, y1, x2, y2] of [[0, 0, FALL, 0], [WIDE, 0, WIDE - FALL, 0], [0, 0, 0, FALL], [0, TALL, 0, TALL - FALL]] as const) {
    // El resplandor cae a negro antes de los bordes, sin llegar a las luces del marco
    const veil = pen.createLinearGradient(x1, y1, x2, y2);
    for (const [at, color] of [[0, sky[0]], [0.4, `${sky[0]}b0`], [1, `${sky[0]}00`]] as const) veil.addColorStop(at, color);
    pen.fillStyle = veil;
    pen.fillRect(0, 0, WIDE, TALL);
  }
  const ground = await pictureOf(root.querySelector<SVGSVGElement>(".glow-ground")!, width * DENSITY);
  pen.drawImage(ground, x - width / 2, top, width, bottom - top);
  const isle = await pictureOf(root.querySelector<SVGSVGElement>(".glow-isle[data-worn] svg")!, ISLE.width * unit * DENSITY);
  pen.drawImage(isle, x + ISLE.x * unit, y + ISLE.y * unit, ISLE.width * unit, ISLE.height * unit);
  const px = numberSize(number.length, middle) * unit;
  pen.save();
  pen.font = `800 ${px}px ${DISPLAY}`;
  pen.textAlign = "center";
  if ("letterSpacing" in pen) pen.letterSpacing = `${-0.045 * px}px`;
  const center = y + middle.number * unit;
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = pen.measureText(number);
  const metal = pen.createLinearGradient(0, center - (up + down) / 2, 0, center + (up + down) / 2);
  for (const [at, color] of mirror ?? []) metal.addColorStop(at, color);
  pen.fillStyle = mirror ? metal : stamp[1];
  if (finish === "chrome") {
    // Sobre el nácar, el espejo claro necesita su filo
    [pen.strokeStyle, pen.lineWidth, pen.lineJoin] = [stamp[2], 2 * unit, "round"];
    pen.strokeText(number, x, center + (up - down) / 2);
  }
  pen.fillText(number, x, center + (up - down) / 2);
  pen.restore();
}

/** La persona como está en ese instante, lista para ponerla en su lugar. */
export async function personNow(person: SVGSVGElement, { name, role }: StoryWords, density: number, { x, y, unit }: Spot): Promise<(pen: Pen) => void> {
  const box = withMargin(person, HALO_MARGIN);
  const { width: wide, feet } = standing(nameOnPlate(name).lines.length, Boolean(role));
  const scale = (wide * unit) / person.viewBox.baseVal.width;
  const [width, height] = [box.width * scale, box.height * scale];
  const picture = await createImageBitmap(await pictureOf(person, width * density, box));
  // Los pies del dibujo van en y = 326, contados desde su propio papel.
  return (pen) => pen.drawImage(picture, x - width / 2, y + feet * unit - (326 - box.y) * scale, width, height);
}
export const personIn = (root: HTMLElement): SVGSVGElement => root.querySelector<SVGSVGElement>(".glow-person svg")!;

/** El dibujo de la medalla ya está en la página, pegado o esperando para caer (badge/Seal.tsx). Null si no hay. */
export const sealIn = (root: HTMLElement): SVGSVGElement | null => root.querySelector<SVGSVGElement>(".seal-medal .medal");
/** El borde de calcomanía de la medalla se sale un poco de su papel, y tiene que entrar entera en la imagen. */
const [SEAL_MARGIN, SEAL_EDGE] = [8, 8];
/** Cuánto gira mientras baja, en grados, y desde qué altura. */
const [SEAL_SPIN, SEAL_LIFT] = [62, 70];

/** El sello de haber estado, en su esquina o cayendo hacia ella. */
export async function sealNow(medal: SVGSVGElement, { name, role }: StoryWords, density: number, spot: Spot): Promise<(pen: Pen, moment?: Pick<Moment, "seal" | "flash">) => void> {
  const side = SEAL.size * spot.unit;
  const box = withMargin(medal, SEAL_MARGIN);
  const wide = (side * box.width) / medal.viewBox.baseVal.width;
  const picture = await createImageBitmap(await pictureOf(medal, wide * density * 1.5, box));
  const x = Math.max(spot.x - spot.width / 2 + SEAL.x * spot.unit, side / 2 + SEAL_EDGE);
  const y = spot.bottom - (plateTop(nameOnPlate(name).lines.length, Boolean(role)) + 2) * spot.unit - side / 2;
  return (pen, { seal, flash } = { seal: 1, flash: 0 }) => {
    if (seal <= 0) return;
    const above = Math.max(0, seal - 1);
    pen.save();
    pen.translate(x, y);
    // Su sombra, y el destello del golpe
    pen.fillStyle = `rgba(8, 15, 27, ${(0.42 * Math.min(1, seal)) / (1 + 3 * above)})`;
    pen.beginPath();
    pen.arc(0, side * 0.05, side * 0.41 * Math.min(1, seal), 0, 2 * Math.PI);
    pen.fill();
    if (flash > 0) {
      // El mismo de la página: la silueta de la medalla, que se estira hasta el doble
      const stretch = (side / (2 * MEDAL.reach)) * (2 - flash);
      pen.save();
      pen.rotate((SEAL.tilt * Math.PI) / 180);
      pen.scale(stretch, stretch);
      pen.fillStyle = `rgba(255, 240, 189, ${flash})`;
      pen.fill(new Path2D(SILHOUETTE));
      pen.restore();
    }
    pen.translate(above * SEAL_LIFT * 0.6, -above * SEAL_LIFT);
    pen.rotate(((SEAL.tilt - above * SEAL_SPIN) * Math.PI) / 180);
    pen.drawImage(picture, (-wide * seal) / 2, (-wide * seal) / 2, wide * seal, wide * seal);
    pen.restore();
  };
}

/** Lo que se lee sobre la credencial. Atrás pasa el arcoíris y las letras llevan un borde, menos en la negra: ahí van sobre lo negro. */
export function writeWords(pen: Pen, { finish, ink, edge, middle }: Dress, words: StoryWords, { x, width, unit, top }: Spot): void {
  const k = unit * LETTERS;
  const write = (text: string, x: number, y: number, font: string, align: CanvasTextAlign) => {
    [pen.font, pen.textAlign, pen.lineWidth, pen.lineJoin] = [font, align, 5, "round"];
    [pen.strokeStyle, pen.fillStyle] = [edge, ink];
    if (finish !== "black") pen.strokeText(text, x, y);
    pen.fillText(text, x, y);
  };
  const [left, right] = [x - width / 2 + 18 * k, x + width / 2 - 18 * k];

  const { lines, size } = eventOnCard(words.event);
  const px = size * unit;
  lines.forEach((line, i) => write(line, left, top + 18 * k + px * (0.86 + i * 1.06), `800 ${px}px ${DISPLAY}`, "left"));
  write(words.time, right, top + 57 * k, `800 ${21 * k}px ${DISPLAY}`, "right");
  write(words.date, right, top + 33 * k, `700 ${14.5 * k}px ${TEXT}`, "right");
  if (!words.number) return;
  const lead = middle.lead.size * 1.02 * unit;
  pen.font = `800 ${lead}px ${DISPLAY}`;
  // "Conmigo somos" es más larga que lo que se lee en la pantalla: en la negra se achica hasta que entra en el disco
  const fits = finish === "black" ? Math.min(1, (LEAD_ROOM * unit) / pen.measureText(words.lead).width) : 1;
  write(words.lead, x, top + (middle.lead.top + middle.lead.size * 0.94) * unit, `800 ${lead * fits}px ${DISPLAY}`, "center");
}

/** El nombre, sobre su papel, a caballo del borde. */
export function writeName(pen: Pen, { tag }: Dress, { name, role }: StoryWords, { x, unit, bottom }: Spot): void {
  const k = unit * LETTERS;
  const { lines, size } = nameOnPlate(name);
  const px = size * unit;
  pen.font = `800 ${px}px ${DISPLAY}`;
  const width = Math.max(120 * k, ...lines.map((line) => pen.measureText(line).width)) + 40 * k;
  const height = 24 * k + lines.length * px * 1.02 + (role ? 18 * k : 0);
  const top = bottom + 24 * k - height;
  [pen.fillStyle, pen.strokeStyle, pen.lineWidth] = [tag.paper, tag.line, 1.5];
  pen.beginPath();
  roundBox(pen, x - width / 2, top, width, height, 17 * k);
  pen.fill();
  pen.stroke();
  pen.fillStyle = tag.ink;
  pen.textAlign = "center";
  lines.forEach((line, i) => pen.fillText(line, x, top + 12 * k + px * (0.82 + i * 1.02)));
  if (!role) return;
  pen.font = `700 ${13 * k}px ${TEXT}`;
  pen.fillText(role, x, top + height - 12 * k);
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
  const left = WIDE / 2 - (LOGO + GAP + wide * scale) / 2;
  // Atrás pasan los rayos del halo: las letras los apartan con el color del cielo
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
  const spot = spotOf(dress);
  if (paint) paintLit(pen, paint, spot);
  else await paintFlat(pen, root, dress, words.number, spot);
  (await personNow(personIn(root), words, DENSITY, spot))(pen);
  writeWords(pen, dress, words, spot);
  writeName(pen, dress, words, spot);
  const medal = sealIn(root);
  if (medal) (await sealNow(medal, words, DENSITY, spot))(pen);
  writeSource(pen, dress);
  return sheet;
}

export const storyFile = (sheet: HTMLCanvasElement): Promise<File> =>
  new Promise((done, fail) => sheet.toBlob((blob) => (blob ? done(new File([blob], "rumbo.jpg", { type: "image/jpeg" })) : fail(new Error("blob"))), "image/jpeg", 0.92));
