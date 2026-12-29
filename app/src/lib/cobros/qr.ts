// El QR de una cuenta: una dirección que abre cualquier cámara, así que va tal cual y no en el modo de la credencial, que
// solo sabe de mayúsculas (qr-svg.ts).
import qrcode from "qrcode-generator";

export const billUrl = (origin: string, code: string): string => `${origin}/pagar/${code}`;

/** El QR como etiqueta <svg> escalable, con su margen blanco. */
export function billQr(origin: string, code: string): string {
  const qr = qrcode(0, "M");
  qr.addData(billUrl(origin, code), "Byte");
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 3, scalable: true });
}
