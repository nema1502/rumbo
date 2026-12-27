// El logo propio, achicado en el navegador antes de viajar: hasta 256 píxeles y menos de 40 KB, que es lo que el servidor
// acepta. Sea el archivo que sea (también un SVG), lo que sale es un PNG o un JPG: son los que sabe dibujar la imagen que se
// ve al compartir el enlace (server/evento/tapa.ts). De paso se mira de qué color es.
import type { AccentId } from "../../../world/types.ts";
import { LOGO_MAX_BYTES } from "../../../world/saving.ts";
import { accentOf } from "./logo-color.ts";

/** Un archivo más grande que esto no es un logo, y abrirlo puede trabar un celular. */
const FILE_MAX_BYTES = 15 * 1024 * 1024;

export interface Attempt {
  /** El lado más largo, en píxeles. */
  side: number;
  type: "image/png" | "image/jpeg";
  quality?: number;
}

/** De lo mejor a lo más liviano. Un JPG pesa mucho menos en una foto, y no guarda la transparencia: va donde no hay. */
export const ATTEMPTS: readonly Attempt[] = [256, 192, 144, 104, 72].flatMap((side): Attempt[] => [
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

/** Abre la imagen con lo que el navegador ya sabe hacer. Adentro de un <img>, un SVG no puede correr nada. */
async function open(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function draw(image: HTMLImageElement, side: number): { canvas: HTMLCanvasElement; pixels: Uint8ClampedArray } {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, fitted(image.naturalWidth, image.naturalHeight, side));
  const context = canvas.getContext("2d");
  context?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, pixels: context?.getImageData(0, 0, canvas.width, canvas.height).data ?? new Uint8ClampedArray() };
}

function encode(image: HTMLImageElement, { side, type, quality }: Attempt): Promise<Blob | null> {
  const { canvas, pixels } = draw(image, side);
  if (type === "image/jpeg" && !isOpaque(pixels)) return Promise.resolve(null);
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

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

/** Con esto alcanza para saber de qué color es. */
const COLOR_SIDE = 48;

/** El logo listo para la bandera, o null si el archivo no es una imagen que sirva. */
export async function readLogo(file: File): Promise<ReadyLogo | null> {
  if (file.size > FILE_MAX_BYTES) return null;
  try {
    const image = await open(file);
    const small = await firstThatFits((attempt) => encode(image, attempt));
    const logoUrl = small && (await asDataUrl(small));
    return logoUrl ? { logoUrl, accent: accentOf(draw(image, COLOR_SIDE).pixels) } : null;
  } catch {
    // No es una imagen, o el navegador no la sabe abrir.
    return null;
  }
}
