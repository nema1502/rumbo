// El logo propio de un evento, el que va en su bandera: qué archivo se acepta y en qué dirección se ve. Se mira lo que el
// archivo es, byte por byte, y no lo que dice ser: un SVG, o una página disfrazada de imagen, no entran. Lo abre el celular
// de cada persona que asiste, así que también tiene que ser chico una vez abierto.
import { createHash } from "node:crypto";
import { LOGO_MAX_BYTES } from "../../world/saving.ts";

/** Los tipos que se aceptan, por su extensión, y con cuál se los sirve. */
export const LOGO_TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;
export type LogoType = keyof typeof LOGO_TYPES;

export interface Logo {
  type: LogoType;
  bytes: Uint8Array<ArrayBuffer>;
}

/** Lo que ocupa escrito en base64, con su encabezado: uno más largo ni se abre. */
const MAX_TEXT = Math.ceil(LOGO_MAX_BYTES / 3) * 4 + "data:image/jpeg;base64,".length;
/** Un archivo de 40 KB puede abrirse en una imagen de miles de millones de puntos, y colgar el celular de quien la mira. */
const MAX_SIDE = 1024;

interface Size {
  width: number;
  height: number;
}

/** El archivo que viaja con el plan, como lo da el navegador (data:image/png;base64,...). Null si no sirve de logo. */
export function decodeLogo(dataUrl: string): Logo | null {
  if (dataUrl.length > MAX_TEXT) return null;
  const [, base64] = /^data:image\/[a-z]+;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl) ?? [];
  if (!base64) return null;
  const bytes = new Uint8Array(Buffer.from(base64, "base64"));
  return bytes.length <= LOGO_MAX_BYTES ? checkLogo(bytes) : null;
}

const READERS: Record<LogoType, (view: DataView) => Size | null> = { png: pngSize, jpg: jpgSize, webp: webpSize };

/** Qué imagen es, según sus bytes. Null si no es ninguna de las que se aceptan, o si es enorme. */
function checkLogo(bytes: Uint8Array<ArrayBuffer>): Logo | null {
  const view = new DataView(bytes.buffer);
  for (const type of ["png", "jpg", "webp"] as const) {
    const size = sizeOrNull(READERS[type], view);
    if (size) return [size.width, size.height].every((side) => side >= 1 && side <= MAX_SIDE) ? { type, bytes } : null;
  }
  return null;
}

/** Leer más allá del final lanza un RangeError: un archivo cortado no es una imagen. */
function sizeOrNull(read: (view: DataView) => Size | null, view: DataView): Size | null {
  try {
    return read(view);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

const ascii = (view: DataView, at: number, length: number): string => String.fromCharCode(...Array.from({ length }, (_, i) => view.getUint8(at + i)));

/** La firma de los ocho bytes de todo PNG; su primer bloque, IHDR, empieza con el ancho y el alto. */
function pngSize(view: DataView): Size | null {
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a || ascii(view, 12, 4) !== "IHDR") return null;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Un JPEG es una fila de bloques, cada uno con su largo. El que dice el tamaño es SOF: de C0 a CF, menos tres que son otra cosa. */
function jpgSize(view: DataView): Size | null {
  if (view.getUint16(0) !== 0xffd8) return null;
  const startOfScan = 0xda;
  const notFrames = [0xc4, 0xc8, 0xcc];
  for (let at = 2; view.getUint8(at) === 0xff; ) {
    const marker = view.getUint8(at + 1);
    if (marker === startOfScan) return null;
    if (marker >= 0xc0 && marker <= 0xcf && !notFrames.includes(marker)) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

/** Un WebP dice su tamaño según cómo esté guardado: con pérdida (VP8), sin pérdida (VP8L) o con extras (VP8X). */
function webpSize(view: DataView): Size | null {
  if (ascii(view, 0, 4) !== "RIFF" || ascii(view, 8, 4) !== "WEBP") return null;
  const fourteenBits = 0x3fff;
  const kind = ascii(view, 12, 4);
  if (kind === "VP8 ") return { width: view.getUint16(26, true) & fourteenBits, height: view.getUint16(28, true) & fourteenBits };
  if (kind === "VP8L") {
    const packed = view.getUint32(21, true);
    return { width: (packed & fourteenBits) + 1, height: ((packed >>> 14) & fourteenBits) + 1 };
  }
  // Los dos lados van en tres bytes, uno menos de lo que miden.
  const side = (at: number) => 1 + view.getUint16(at, true) + view.getUint8(at + 2) * 0x10000;
  return kind === "VP8X" ? { width: side(24), height: side(27) } : null;
}

// ---------- Su dirección ----------

/** El id de un logo sale del evento y de la imagen: nadie lo adivina, y el mismo logo en dos eventos se saca de cada uno. */
export function logoId(eventId: string, { bytes }: Logo): string {
  return createHash("sha256").update(eventId, "utf8").update(bytes).digest("hex").slice(0, 32);
}

/** Dónde se ve. Lleva la extensión para que quien arma otra imagen con él sepa qué es sin bajarlo. */
export function logoPath(id: string, type: LogoType): string {
  return `/api/logo/${id}.${type}`;
}

export function isLogoType(value: unknown): value is LogoType {
  return typeof value === "string" && Object.hasOwn(LOGO_TYPES, value);
}

/** El id y el tipo que dice una dirección, o null si no es la de un logo. */
export function parseLogoFile(file: string): { id: string; type: LogoType } | null {
  const [, id, type] = /^([0-9a-f]{32})\.([a-z]+)$/.exec(file) ?? [];
  return id && isLogoType(type) ? { id, type } : null;
}
