// Un MP4 con un solo video H.264 de cuadros parejos, y sin sonido: lo justo para compartir una historia. Las cajas son las de ISO/IEC
// 14496-12. Los cuadros salen del codificador del navegador (film.ts), que ya los entrega con el largo adelante, como los quiere este
// formato.

export interface Frame {
  data: Uint8Array;
  isKey: boolean;
}

/** Lo que el codificador dice de lo que hizo. Viene con el primer cuadro (metadata.decoderConfig). */
export type Made = Pick<VideoDecoderConfig, "codedWidth" | "codedHeight" | "description">;

const TICKS = 90_000;
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];

const text = (letters: string) => new TextEncoder().encode(letters);
const u16 = (...numbers: number[]) => Uint8Array.from(numbers.flatMap((n) => [n >> 8, n]));
const u32 = (...numbers: number[]) => Uint8Array.from(numbers.flatMap((n) => [n >> 24, n >> 16, n >> 8, n]));

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 8));
  whole.set(u32(whole.length));
  whole.set(text(type), 4);
  let at = 8;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

const bytesOf = (source: AllowSharedBufferSource): Uint8Array => (ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source));

/**
 * Si con lo que dijo el codificador el video se va a poder abrir. Firefox repite un byte ahí adentro y corre todo lo que sigue
 * (bugzilla.mozilla.org, 2031056): el perfil, que está escrito dos veces, no coincide.
 */
export function isSound({ description }: Made): boolean {
  if (!description) return false;
  const bytes = bytesOf(description);
  return bytes[9] === bytes[1];
}

/** Los colores en que va el video, los de film.glsl.ts. Sin decirlo, cada programa adivina. */
const COLOR = box("colr", text("nclx"), u16(1, 1, 1), Uint8Array.of(0));

export function mp4({ codedWidth: width = 0, codedHeight: height = 0, description }: Made, fps: number, frames: readonly Frame[]): Blob {
  const count = frames.length;
  const [step, length] = [TICKS / fps, (count * TICKS) / fps];
  const keys = frames.flatMap(({ isKey }, i) => (isKey ? [i + 1] : []));
  const picture = box(
    "avc1", u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
    box("avcC", bytesOf(description!)), COLOR,
  );
  const table = (first: number) => box(
    "stbl", box("stsd", u32(0, 1), picture), box("stts", u32(0, 1, count, step)), box("stss", u32(0, keys.length, ...keys)),
    box("stsc", u32(0, 1, 1, count, 1)), box("stsz", u32(0, 0, count, ...frames.map(({ data }) => data.length))), box("stco", u32(0, 1, first)),
  );
  const media = (first: number) => box(
    "mdia", box("mdhd", u32(0, 0, 0, TICKS, length), u16(0x55c4, 0)), box("hdlr", u32(0, 0), text("vide"), u32(0, 0, 0), text("Rumbo\0")),
    box("minf", box("vmhd", u32(1, 0, 0)), box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))), table(first)),
  );
  // Adelante va el índice: así el video empieza a verse antes de haber bajado entero.
  const index = (first: number) => box(
    "moov", box("mvhd", u32(0, 0, 0, TICKS, length, 0x10000), u16(0x100, 0), u32(0, 0, ...MATRIX, 0, 0, 0, 0, 0, 0, 2)),
    box("trak", box("tkhd", u32(3, 0, 0, 1, 0, length, 0, 0, 0, 0, ...MATRIX, width << 16, height << 16)), media(first)),
  );
  const start = box("ftyp", text("isom"), u32(512), text("isomiso2avc1mp41"));
  const bytes = frames.reduce((sum, { data }) => sum + data.length, 8);
  return new Blob([start, index(start.length + index(0).length + 8), u32(bytes), text("mdat"), ...frames.map(({ data }) => data)] as BlobPart[], { type: "video/mp4" });
}
