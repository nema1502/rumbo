// Dibuja el QR de una credencial como SVG. Sirve en el servidor (la exportación) y en el navegador.
import qrcode from "qrcode-generator";

export interface QrSvgOptions {
  /** El tamaño de cada módulo, en unidades del SVG. */
  cellSize?: number;
  /** El margen blanco alrededor, en módulos. La marca pide al menos dos. */
  margin?: number;
}

/** El QR como etiqueta <svg> escalable (con viewBox, sin ancho fijo). */
export function renderQrSvg(payload: string, { cellSize = 4, margin = 2 }: QrSvgOptions = {}): string {
  const qr = qrcode(0, "M");
  qr.addData(payload, "Alphanumeric");
  qr.make();
  return qr.createSvgTag({ cellSize, margin, scalable: true });
}

/**
 * Cómo se escribe adentro. "Alphanumeric" es lo que lleva una credencial, solo mayúsculas y números, y sale con cuadraditos más
 * grandes. Una dirección tiene minúsculas: va en "Byte".
 */
export type QrMode = "Alphanumeric" | "Byte";

/** La matriz de módulos (true es oscuro), por si se quiere dibujar con otra cosa. */
export function renderQrMatrix(payload: string, mode: QrMode = "Alphanumeric"): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(payload, mode);
  qr.make();
  const size = qr.getModuleCount();
  const rows: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) row.push(qr.isDark(r, c));
    rows.push(row);
  }
  return rows;
}

/** Un QR como un solo trazo, con su margen, para dibujarlo en un <svg> propio. */
export interface QrDrawing {
  /** El lado del dibujo, en cuadraditos. */
  size: number;
  path: string;
}

/** El margen blanco, en cuadraditos: sin él, un lector no encuentra el borde. */
const QUIET = 2;

export function drawQr(payload: string, mode?: QrMode): QrDrawing {
  const rows = renderQrMatrix(payload, mode);
  const squares = rows.flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x + QUIET} ${y + QUIET}h1v1h-1z` : "")));
  return { size: rows.length + QUIET * 2, path: squares.join("") };
}
