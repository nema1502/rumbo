// Lee el QR de la cámara: qué parte del cuadro mirar y qué dice. Lo usa el escáner (Camara.tsx).
import decodeQR, { _QRScanner } from "qr/decode.js";

type Size = { width: number; height: number };
type Box = Size & { left: number; top: number };
type Square = { x: number; y: number; side: number };
type Frame = Pick<ImageData, "data" | "width" | "height">;

/**
 * El cuadrado de la cámara que se lee, en píxeles de la cámara: el más grande que entra, corrido hasta donde está la mira en la
 * pantalla. El video llena su caja y lo que sobra queda afuera (object-fit: cover): leer eso cuesta tiempo y nadie lo ve.
 */
export function aimSquare(camera: Size, box: Box, aim: Box): Square {
  const side = Math.min(camera.width, camera.height);
  const zoom = Math.max(box.width / camera.width, box.height / camera.height) || 1;
  /** De cuánto se corre la mira del medio de la caja, a dónde empieza el cuadrado. */
  const start = (shift: number, length: number) => Math.max(0, Math.min(length - side, (length - side) / 2 + shift / zoom));
  return {
    side,
    x: start(aim.left + aim.width / 2 - box.left - box.width / 2, camera.width),
    y: start(aim.top + aim.height / 2 - box.top - box.height / 2, camera.height),
  };
}

/** A qué lado se lleva la mira para leerla, en píxeles. Más que lo que da la cámara, a propósito: agrandado, un QR se lee de más lejos. */
export const DECODE_SIDE = 960;
/** Cada intento mira con otro giro. A la biblioteca le cuesta un QR en diagonal, y así siempre hay uno que lo ve casi derecho. */
const TURNS = [0, Math.PI / 6, -Math.PI / 6];

/** Cómo se dibuja la cámara para ese intento (los seis números de setTransform): el cuadrado de la mira llena el lienzo, con el giro que toca. */
export function lookAt({ x, y, side }: Square, attempt: number): [number, number, number, number, number, number] {
  const turn = TURNS[attempt % TURNS.length]!;
  const [cos, sin] = [(Math.cos(turn) * DECODE_SIDE) / side, (Math.sin(turn) * DECODE_SIDE) / side];
  const [middleX, middleY] = [x + side / 2, y + side / 2];
  return [cos, sin, -sin, cos, DECODE_SIDE / 2 - cos * middleX + sin * middleY, DECODE_SIDE / 2 - sin * middleX - cos * middleY];
}

/** Un solo lienzo por cámara. Al girar quedan esquinas sin cubrir: se limpian con la matriz identidad. */
export function cameraFrames(canvas: HTMLCanvasElement) {
  if (canvas.width !== DECODE_SIDE) canvas.width = DECODE_SIDE;
  if (canvas.height !== DECODE_SIDE) canvas.height = DECODE_SIDE;
  let ctx: CanvasRenderingContext2D | null = null;
  return (video: HTMLVideoElement, square: Square, attempt: number) => {
    ctx ??= canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.resetTransform();
    ctx.clearRect(0, 0, DECODE_SIDE, DECODE_SIDE);
    ctx.setTransform(...lookAt(square, attempt));
    ctx.drawImage(video, 0, 0, video.videoWidth, video.videoHeight);
    return ctx.getImageData(0, 0, DECODE_SIDE, DECODE_SIDE);
  };
}

/** El lado de cada zona, en píxeles. Entran varios cuadritos del QR, así que su promedio es el gris del medio. */
const ZONE = 24;

/** Un lector por sesión visible, sin compartir cuadros ni resultados entre cámaras. */
export function cameraReader() {
  const scanner = new _QRScanner({ maxSize: { width: DECODE_SIDE, height: DECODE_SIDE } });
  return (frame: Frame) => {
    try {
      return readFrame(frame, scanner);
    } finally {
      scanner.clean();
    }
  };
}

function decode(frame: Frame, scanner?: _QRScanner): string | null {
  try {
    if (!scanner) return decodeQR(frame);
    scanner.addImage(frame);
    const result = scanner.decode()[0];
    return typeof result === "string" ? result : null;
  } catch {
    return null; // qr avisa con un error cuando el cuadro no trae un código que se lea.
  }
}

/**
 * Lo que dice el QR, o null. Si no se lee a la primera, prueba con el contraste parejo: con el sol en la pantalla, con poco
 * brillo o de noche, el blanco de una zona es más oscuro que el negro de otra. Escribe sobre el cuadro que recibe.
 */
export const readFrame = (frame: Frame, scanner?: _QRScanner): string | null =>
  decode(frame, scanner) ?? decode(evenContrast(frame), scanner);

/** Cada punto contra el promedio de su zona y las vecinas, con la ganancia que pida el cuadro. */
function evenContrast(frame: Frame): Frame {
  const { data, width, height } = frame;
  const columns = Math.ceil(width / ZONE);
  const rows = Math.ceil(height / ZONE);
  const zoneOf = (x: number, y: number) => Math.floor(y / ZONE) * columns + Math.floor(x / ZONE);
  // El verde alcanza como brillo, y con uno de cada cuatro puntos el promedio es el mismo.
  const sum = new Float32Array(columns * rows);
  const count = new Float32Array(columns * rows);
  // ZONE es par: empezar en cada esquina conserva exactamente el muestreo de dos en dos.
  for (let zone = 0; zone < sum.length; zone++) {
    const left = (zone % columns) * ZONE;
    const top = Math.floor(zone / columns) * ZONE;
    const right = Math.min(width, left + ZONE);
    const bottom = Math.min(height, top + ZONE);
    let total = 0;
    for (let y = top; y < bottom; y += 2) {
      for (let x = left; x < right; x += 2) total += data[(y * width + x) * 4 + 1]!;
    }
    sum[zone] = total;
    count[zone] = Math.ceil((right - left) / 2) * Math.ceil((bottom - top) / 2);
  }
  const mean = sum.map((_, zone) => {
    const [column, row] = [zone % columns, Math.floor(zone / columns)];
    let [total, points] = [0, 0];
    for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
      for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c++) {
        total += sum[r * columns + c]!;
        points += count[r * columns + c]!;
      }
    }
    return total / points;
  });
  let [spread, points] = [0, 0];
  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      spread += Math.abs(data[(y * width + x) * 4 + 1]! - mean[zoneOf(x, y)]!);
      points++;
    }
  }
  const gain = Math.min(8, 70 / (spread / points + 1));
  // Por zonas y no por renglones: el promedio se busca una vez, y esto corre en cada cuadro.
  for (let zone = 0; zone < mean.length; zone++) {
    const [left, top] = [(zone % columns) * ZONE, Math.floor(zone / columns) * ZONE];
    const middle = mean[zone]!;
    for (let y = top; y < Math.min(height, top + ZONE); y++) {
      for (let x = left, at = (y * width + left) * 4; x < Math.min(width, left + ZONE); x++, at += 4) {
        // El canal verde ya redondea y limita el valor a un byte.
        data[at + 1] = 128 + (data[at + 1]! - middle) * gain;
        data[at] = data[at + 2] = data[at + 1]!;
      }
    }
  }
  return frame;
}
