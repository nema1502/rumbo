// Imágenes chicas para las pruebas del logo. El PNG es de verdad y se abre; de los otros van los encabezados, que es donde
// cada formato dice qué es y cuánto mide.
import { crc32, deflateSync } from "node:zlib";

const u32 = (n) => Buffer.from([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u16 = (n) => Buffer.from([n >>> 8, n & 255]);

/** Un PNG de un solo color. `relleno` suma bytes en un bloque de texto, para que pese lo que haga falta. */
export function png(ancho, alto, { relleno = 0 } = {}) {
  const bloque = (tipo, datos) => {
    const cuerpo = Buffer.concat([Buffer.from(tipo, "latin1"), datos]);
    return Buffer.concat([u32(datos.length), cuerpo, u32(crc32(cuerpo))]);
  };
  const filas = Buffer.concat(Array.from({ length: Math.min(alto, 64) }, () => Buffer.alloc(1 + Math.ceil(ancho / 8))));
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    bloque("IHDR", Buffer.concat([u32(ancho), u32(alto), Buffer.from([1, 0, 0, 0, 0])])),
    ...(relleno ? [bloque("tEXt", Buffer.alloc(relleno, "a"))] : []),
    bloque("IDAT", deflateSync(filas)),
    bloque("IEND", Buffer.alloc(0)),
  ]);
}

/** Un JPEG con un bloque de texto antes del que dice el tamaño, como los de una cámara. */
export function jpg(ancho, alto) {
  const comentario = Buffer.concat([Buffer.from([0xff, 0xfe]), u16(7), Buffer.from("hola\0")]);
  const marco = Buffer.concat([Buffer.from([0xff, 0xc2]), u16(17), Buffer.from([8]), u16(alto), u16(ancho), Buffer.alloc(10)]);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), u16(16), Buffer.from("JFIF\0"), Buffer.alloc(9), comentario, marco, Buffer.from([0xff, 0xd9])]);
}

/** Un WebP en cualquiera de sus tres formas: "VP8 ", "VP8L" o "VP8X". */
export function webp(ancho, alto, forma = "VP8 ") {
  const cuerpo = Buffer.alloc(18);
  if (forma === "VP8 ") {
    Buffer.from([0x9d, 0x01, 0x2a]).copy(cuerpo, 3);
    cuerpo.writeUInt16LE(ancho, 6);
    cuerpo.writeUInt16LE(alto, 8);
  } else if (forma === "VP8L") {
    cuerpo[0] = 0x2f;
    cuerpo.writeUInt32LE(((ancho - 1) | ((alto - 1) << 14)) >>> 0, 1);
  } else {
    cuerpo.writeUIntLE(ancho - 1, 4, 3);
    cuerpo.writeUIntLE(alto - 1, 7, 3);
  }
  const largo = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n);
    return b;
  };
  return Buffer.concat([Buffer.from("RIFF"), largo(12 + cuerpo.length), Buffer.from(`WEBP${forma}`), largo(cuerpo.length), cuerpo]);
}

/** Como la manda el navegador. `dice` es el tipo que declara, que puede ser mentira. */
export const comoTexto = (bytes, dice = "image/png") => `data:${dice};base64,${Buffer.from(bytes).toString("base64")}`;
