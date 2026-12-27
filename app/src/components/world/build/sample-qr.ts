// El QR de la credencial de muestra. Es uno de verdad, y lo que dice adentro es que no abre nada: si alguien lo escanea, la
// puerta no lo reconoce. Lo arma el servidor una vez, así el navegador no baja con qué dibujar un QR que nunca cambia.
import { renderQrMatrix } from "../../../lib/qr-svg.ts";

/** Un QR lleva solo mayúsculas y números en el modo en que Rumbo los escribe. */
const TEXT = "MUESTRA DE RUMBO. NO ES UNA CREDENCIAL";
/** El margen blanco, en cuadraditos: sin él, un lector no encuentra el borde. */
const QUIET = 2;

export interface QrDrawing {
  /** El lado del dibujo, en cuadraditos. */
  size: number;
  path: string;
}

export function sampleQr(): QrDrawing {
  const rows = renderQrMatrix(TEXT);
  const squares = rows.flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x + QUIET} ${y + QUIET}h1v1h-1z` : "")));
  return { size: rows.length + QUIET * 2, path: squares.join("") };
}
