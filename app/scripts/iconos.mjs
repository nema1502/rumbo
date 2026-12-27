// In English: draws every file that carries the Rumbo mark and cannot import it. The one source is src/components/marca/aro.ts:
// change it there, run this, and commit what it writes.
//
// Dibuja todo lo que lleva la marca y no la puede importar: la pestaña, la app instalada, el inicio del celular, el HTML de la
// landing, los documentos que se imprimen y la guía de marca. Sale todo del mismo dibujo (src/components/marca/aro.ts): se
// cambia ahí, se corre esto y se sube lo que escribió. Después de juntar ramas conviene correrlo de nuevo: si una trajo la marca
// vieja en alguna página, queda la de ahora.
//
//   node scripts/iconos.mjs            escribe lo que no está al día
//   node scripts/iconos.mjs --check    no escribe nada: lo lista, y sale con error si hay algo
//
// La imagen para compartir (site/assets/og.png) no sale de acá: es una foto de site/og.html sacada con Chrome.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ARO, BOX, CREAM, FIRME, INK, draw, markSvg } from "../src/components/marca/aro.ts";
import { guidePictures } from "./lib/brand-guide.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Cuánto del cuadro ocupa la marca en un ícono, y cuánto miden sus esquinas. */
const ON_TILE = 0.85;
const CORNER = 16;
/**
 * La pestaña mide 16 píxeles, así que la marca va de frente y llena casi todo el cuadro. Y va con cuadro porque suelta se pierde:
 * en una ventana privada la barra es oscura, pero el navegador contesta que el tema es claro. También es así en las medidas más
 * grandes del .ico, que se muestran achicadas: en una pantalla doble, o en los resultados de un buscador.
 */
const TAB = { pose: FIRME, scale: 0.95, corner: 14 };
/** Android recorta el ícono con la forma que quiere, y solo promete no tocar el círculo del medio, del 80 % del ancho. */
const SAFE = 0.69;

const svg = (inside, size) => `<svg xmlns="http://www.w3.org/2000/svg" ${size ? `width="${size}" height="${size}" ` : ""}viewBox="0 0 ${BOX} ${BOX}" role="img" aria-label="Rumbo">\n${inside}\n</svg>\n`;

/** La marca clara sobre un cuadro de tinta. `corner` es el radio de las esquinas: 0 cuando las redondea el teléfono. */
function tile({ pose, scale, corner, size }) {
  const margin = Number(((BOX * (1 - scale)) / 2).toFixed(2));
  return svg(`  <rect width="${BOX}" height="${BOX}"${corner ? ` rx="${corner}"` : ""} fill="${INK}"/>\n  <g transform="translate(${margin} ${margin}) scale(${scale})">${markSvg(pose, CREAM)}</g>`, size);
}

/**
 * Los archivos con la marca, donde la landing los pide. El navegador los guarda un día, y WhatsApp guarda por dirección la imagen
 * de un enlace: si cambiara el dibujo y no la dirección, quien ya entró seguiría viendo el de antes. Con otro logo, otra palabra.
 */
const VERSION = "aro";
const freshAddresses = (text) => text.replace(/(favicon\.ico|assets\/(?:mark\.svg|apple-touch-icon\.png|og\.png|flujo-[\w${}-]+\.(?:mp4|jpg)))(?:\?v=[\w-]*)?(?=["`])/g, `$1?v=${VERSION}`);

/** La landing es HTML suelto y lleva el dibujo escrito adentro: es el SVG que va al lado del nombre, en cada lugar donde está. */
function inPage(html) {
  const mark = /(<svg viewBox="0 0 64 64"[^>]*>)(?:(?!<\/svg>)[\s\S])*(<\/svg>\s*Rumbo)/g;
  if (html.search(mark) < 0) throw new Error("Una página de la landing ya no tiene la marca al lado del nombre: hay que decirle a este guion cómo encontrarla.");
  return freshAddresses(html.replace(mark, (_, open, close) => `${open}${markSvg(ARO, "currentColor")}${close}`));
}

/** Para LaTeX (informes/rumbo-informe.cls), que entiende los mismos trazos que un SVG. */
function forLatex() {
  const { ink, tip } = draw(ARO);
  return `% Lo escribe scripts/iconos.mjs desde src/components/marca/aro.ts: no se edita a mano.\n\\newcommand\\rumboAroTinta{svg {${ink}}}\n\\newcommand\\rumboAroPunta{svg {${tip}}}\n`;
}

/** Los archivos de texto: su ruta en el repositorio y, con lo que dicen hoy, lo que tienen que decir. */
export const TEXTS = {
  "app/src/app/icon.svg": () => tile(TAB),
  "site/assets/mark.svg": () => tile(TAB),
  "site/assets/logo.svg": () => svg(`  ${markSvg(ARO, "currentColor")}`),
  "app/public/scan/icono.svg": () => tile({ pose: ARO, scale: ON_TILE, corner: CORNER }),
  "site/index.html": inPage,
  "site/numeros.html": inPage,
  "site/og.html": inPage,
  "site/rumbo.js": freshAddresses,
  "app/informes/marca/aro.tex": forLatex,
  ...guidePictures,
};

/** Las imágenes, dibujadas al tamaño justo. El .ico lleva las tres medidas adentro. */
const rounded = (size) => ({ size, pose: ARO, scale: ON_TILE, corner: CORNER });
export const IMAGES = {
  "app/public/scan/icono-192.png": [rounded(192)],
  "app/public/scan/icono-512.png": [rounded(512)],
  "app/public/instalar/icono-lleno-512.png": [{ ...rounded(512), scale: SAFE, corner: 0 }],
  "app/src/app/apple-icon.png": [{ ...rounded(180), corner: 0 }],
  "site/assets/apple-touch-icon.png": [{ ...rounded(180), corner: 0 }],
  "site/favicon.ico": [16, 32, 48].map((size) => ({ ...TAB, size })),
};

/** sharp ya viene con Next, que lo usa para las imágenes: no se suma ninguna dependencia. */
export function loadSharp() {
  const fromApp = createRequire(import.meta.url);
  return createRequire(fromApp.resolve("next/package.json"))("sharp");
}

/** Varios PNG en un .ico: una tabla con la medida de cada uno, y ellos detrás. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  for (const [i, { size, png }] of images.entries()) {
    const row = 6 + 16 * i;
    head.writeUInt8(size, row);
    head.writeUInt8(size, row + 1);
    head.writeUInt16LE(1, row + 4);
    head.writeUInt16LE(32, row + 6);
    head.writeUInt32LE(png.length, row + 8);
    head.writeUInt32LE(offset, row + 12);
    offset += png.length;
  }
  return Buffer.concat([head, ...images.map(({ png }) => png)]);
}

export async function drawImage(path) {
  const sharp = loadSharp();
  const images = [];
  for (const spec of IMAGES[path]) images.push({ size: spec.size, png: await sharp(Buffer.from(tile(spec))).png({ compressionLevel: 9 }).toBuffer() });
  return path.endsWith(".ico") ? ico(images) : images[0].png;
}

const read = (path) => (existsSync(join(REPO, path)) ? readFileSync(join(REPO, path)) : null);

/** Lo que tiene que decir un archivo de texto, o null si ya lo dice. Los fines de línea no cuentan: los cambia git en Windows. */
export function staleText(path) {
  const now = read(path)?.toString("utf8") ?? "";
  const next = TEXTS[path](now);
  return next.replaceAll("\r\n", "\n") === now.replaceAll("\r\n", "\n") ? null : next;
}

/** Las imágenes que hay adentro de un archivo: una, o las del .ico. */
function inside(file) {
  if (file.readUInt32LE(0) !== 0x00010000) return [file];
  return Array.from({ length: file.readUInt16LE(4) }, (_, i) => file.subarray(file.readUInt32LE(6 + 16 * i + 12)).subarray(0, file.readUInt32LE(6 + 16 * i + 8)));
}

/** Si dos imágenes se ven igual. El borde de un trazo puede variar apenas de un sistema a otro, pero en ningún punto cambia del todo. */
function looksSame(before, after) {
  let total = 0;
  for (let i = 0; i < after.length; i++) {
    const gap = Math.abs(before[i] - after[i]);
    if (!(gap < 60)) return false;
    total += gap;
  }
  return before.length === after.length && total / after.length < 0.5;
}

/**
 * La imagen como tiene que quedar, o null si la guardada ya se ve igual. Se comparan los píxeles y no los bytes: cada sistema
 * comprime distinto, y en Linux parecería vieja la que se dibujó en Windows.
 */
export async function staleImage(path) {
  const next = await drawImage(path);
  const now = read(path);
  if (!now) return next;
  const sharp = loadSharp();
  const pixels = (file) => Promise.all(inside(file).map((image) => sharp(image).ensureAlpha().raw().toBuffer()));
  const [before, after] = await Promise.all([pixels(now), pixels(next)]);
  return before.length === after.length && before.every((image, i) => looksSame(image, after[i])) ? null : next;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const stale = [];
  for (const path of [...Object.keys(TEXTS), ...Object.keys(IMAGES)]) {
    const next = path in TEXTS ? staleText(path) : await staleImage(path);
    if (next === null) continue;
    stale.push(path);
    if (check) continue;
    mkdirSync(dirname(join(REPO, path)), { recursive: true });
    writeFileSync(join(REPO, path), next);
  }
  console.log(stale.length === 0 ? "La marca está al día en todos lados." : `${check ? "No están al día" : "Escritos"}:\n  ${stale.join("\n  ")}`);
  if (check && stale.length > 0) process.exitCode = 1;
}
