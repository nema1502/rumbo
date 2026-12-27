// El QR de la credencial de muestra. Es uno de verdad, y lo que dice adentro es que no abre nada: si alguien lo escanea, la
// puerta no lo reconoce. Lo arma el servidor una vez, así el navegador no baja con qué dibujar un QR que nunca cambia.
import { drawQr, type QrDrawing } from "../../../lib/qr-svg.ts";

export type { QrDrawing } from "../../../lib/qr-svg.ts";

/** Un QR lleva solo mayúsculas y números en el modo en que Rumbo los escribe. */
const TEXT = "MUESTRA DE RUMBO. NO ES UNA CREDENCIAL";

export const sampleQr = (): QrDrawing => drawQr(TEXT);
