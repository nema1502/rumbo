// El logo propio, achicado en el navegador antes de viajar: hasta 256 píxeles y menos de 40 KB, que es lo que el servidor
// acepta. Sea el archivo que sea (también un SVG), lo que sale es un PNG o un JPG: son los que sabe dibujar la imagen que se
// ve al compartir el enlace (server/evento/tapa.ts). De paso se mira de qué color es.
//
// Suele ser la foto que se acaba de sacar, y abierta son doce millones de puntos: la abre y la achica el navegador en otro hilo, una
// sola vez, y de la chica salen los demás tamaños. Así la página sigue contestando.
import type { AccentId } from "../../../world/types.ts";
import { LOGO_MAX_BYTES } from "../../../world/saving.ts";
import { accentOf } from "./logo-color.ts";

/** Un archivo más grande que esto no es un logo, y abrirlo puede trabar un celular. */
const FILE_MAX_BYTES = 15 * 1024 * 1024;
/**
 * Cada punto ocupa cuatro bytes al abrirla. Las fotos de siempre, de 12 y de 24 millones, entran; una de 50 llena la memoria. A un SVG no
 * se le cuentan: no tiene puntos, y se dibuja del tamaño que se le pida aunque diga que mide como una lona.
 */
const MAX_POINTS = 30_000_000;
const DRAWING = "image/svg+xml";

export interface Attempt {
  /** El lado más largo, en píxeles. */
  side: number;
  type: "image/png" | "image/jpeg";
  quality?: number;
}

const SIDES = [256, 192, 144, 104, 72] as const;

/** De lo mejor a lo más liviano. Un JPG pesa mucho menos en una foto, y no guarda la transparencia: va donde no hay. */
export const ATTEMPTS: readonly Attempt[] = SIDES.flatMap((side): Attempt[] => [
  { side, type: "image/png" },
  { side, type: "image/jpeg", quality: 0.9 },
  { side, type: "image/jpeg", quality: 0.75 },
]);

/** Prueba en orden y se queda con el primero que entra. Null si ninguno entra. */
export async function firstThatFits(encode: (attempt: Attempt) => Promise<Blob | null>, limit = LOGO_MAX_BYTES): Promise<Blob | null> {
  for (const attempt of ATTEMPTS) {
    const image = await encode(attempt);
    if (image && image.size <= limit) return image;
  }
  return null;
}

/** El ancho y el alto con el lado más largo en `side`, sin deformar y sin agrandar. Un SVG puede no decir cuánto mide. */
export function fitted(width: number, height: number, side: number): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: side, height: side };
  const scale = Math.min(1, side / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Si no tiene ningún punto transparente. `pixels` va de a cuatro: rojo, verde, azul y opacidad. */
export function isOpaque(pixels: Uint8ClampedArray): boolean {
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i]! < 255) return false;
  return true;
}

/** Hasta acá la imagen no está abierta: el navegador leyó cuánto mide, ya derecha si la cámara la giró, y sus puntos esperan. */
function load(url: string): Promise<HTMLImageElement> {
  return new Promise((done, fail) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => fail(new Error("no es una imagen"));
    image.src = url;
  });
}

/**
 * La imagen ya chica, hecha en otro hilo. Null si este navegador no sabe, o si es un SVG, que no se abre así. Se le pide el ancho y nada
 * más: si el alto no es el que tiene que ser, no la enderezó.
 */
async function shrunk(file: File, { width, height }: { width: number; height: number }): Promise<ImageBitmap | null> {
  try {
    const small = await createImageBitmap(file, { resizeWidth: width, resizeQuality: "high" });
    if (Math.abs(small.width - width) <= 1 && Math.abs(small.height - height) <= 1) return small;
    small.close();
  } catch {
    /* se la abre como siempre */
  }
  return null;
}

/** Son chicas y se les leen los puntos: sin la placa de video, que tarda más en arrancar que en dibujarlas. */
const penOf = (canvas: HTMLCanvasElement) => canvas.getContext("2d", { willReadFrequently: true })!;

function draw(image: CanvasImageSource, size: { width: number; height: number }): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), size);
  const pen = penOf(canvas);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(image, 0, 0, size.width, size.height);
  return canvas;
}

const pixelsOf = (canvas: HTMLCanvasElement): Uint8ClampedArray => penOf(canvas).getImageData(0, 0, canvas.width, canvas.height).data;

function asDataUrl(image: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(image);
  });
}

export interface ReadyLogo {
  /** La imagen misma, como data URL. */
  logoUrl: string;
  /** De los colores que puede llevar una isla, el más parecido al suyo. Null si es blanco, negro o gris. */
  accent: AccentId | null;
}
/** Por qué no se pudo: es enorme, o no es una imagen que sirva. */
export type LogoProblem = "tooBig" | "notAnImage";

/** Con esto alcanza para saber de qué color es. */
const COLOR_SIDE = 48;

/** El logo listo para la bandera, o por qué no. Si se eligió otro en el medio (`signal`), deja de trabajar y lo que devuelve no vale. */
export async function readLogo(file: File, signal?: AbortSignal): Promise<ReadyLogo | LogoProblem> {
  if (file.size > FILE_MAX_BYTES) return "tooBig";
  const url = URL.createObjectURL(file);
  try {
    const image = await load(url);
    const { naturalWidth, naturalHeight } = image;
    if (file.type !== DRAWING && naturalWidth * naturalHeight > MAX_POINTS) return "tooBig";
    const size = fitted(naturalWidth, naturalHeight, SIDES[0]);
    const small = signal?.aborted ? null : await shrunk(file, size);
    if (signal?.aborted) return "notAnImage";
    if (!small) await image.decode();
    const sheet = draw(small ?? image, size);
    small?.close();

    const pixels = pixelsOf(sheet);
    const canBeJpg = isOpaque(pixels);
    let drawn = { side: SIDES[0] as number, canvas: sheet };
    const encode = async ({ side, type, quality }: Attempt): Promise<Blob | null> => {
      if (signal?.aborted || (type === "image/jpeg" && !canBeJpg)) return null;
      if (drawn.side !== side) drawn = { side, canvas: draw(sheet, fitted(size.width, size.height, side)) };
      return new Promise((resolve) => drawn.canvas.toBlob(resolve, type, quality));
    };
    const light = await firstThatFits(encode);
    const logoUrl = light && (await asDataUrl(light));
    if (!logoUrl) return "notAnImage";
    return { logoUrl, accent: accentOf(pixelsOf(draw(sheet, fitted(size.width, size.height, COLOR_SIDE)))) };
  } catch {
    // No es una imagen, o el navegador no la sabe abrir.
    return "notAnImage";
  } finally {
    URL.revokeObjectURL(url);
  }
}
