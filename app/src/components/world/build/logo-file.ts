// El logo propio, achicado en el navegador antes de viajar: hasta 256 píxeles y menos de 40 KB, que es lo que el servidor
// acepta. Sea el archivo que sea (también un SVG), lo que sale es una imagen de puntos.
import { LOGO_MAX_BYTES } from "../../../world/saving.ts";

/** Un archivo más grande que esto no es un logo, y abrirlo puede trabar un celular. */
const FILE_MAX_BYTES = 15 * 1024 * 1024;

export interface Attempt {
  /** El lado más largo, en píxeles. */
  side: number;
  type: "image/webp" | "image/png";
  quality?: number;
}

/**
 * De lo mejor a lo más liviano. WebP guarda la transparencia y pesa poco. Hay navegadores que no lo saben escribir y dan
 * PNG aunque se les pida: por eso cada tamaño se prueba también así.
 */
export const ATTEMPTS: readonly Attempt[] = [256, 192, 144, 104].flatMap((side): Attempt[] => [
  { side, type: "image/webp", quality: 0.9 },
  { side, type: "image/webp", quality: 0.7 },
  { side, type: "image/png" },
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

function draw(image: HTMLImageElement, { side, type, quality }: Attempt): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  const size = fitted(image.naturalWidth, image.naturalHeight, side);
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext("2d")?.drawImage(image, 0, 0, size.width, size.height);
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

/** El logo listo para la bandera, como data URL, o null si el archivo no es una imagen que sirva. */
export async function shrinkLogo(file: File): Promise<string | null> {
  if (file.size > FILE_MAX_BYTES) return null;
  try {
    const image = await open(file);
    const small = await firstThatFits((attempt) => draw(image, attempt));
    return small && (await asDataUrl(small));
  } catch {
    // No es una imagen, o el navegador no la sabe abrir.
    return null;
  }
}
