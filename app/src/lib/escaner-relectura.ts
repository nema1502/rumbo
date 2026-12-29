import type { Verdict } from "./escaner-api.ts";

const VENTANA_MS = 15_000;
/** Lo que se le espera la firma al celular que la puerta pidió: recién abierta, la credencial muestra un QR sin firmar mientras la consigue. */
const FIRMA_MS = 4_000;

/** Con qué se muestra un pase. "firmado": el QR que firmó el celular de la persona, si con este puede contar para el auspicio. */
export type QrDelPase = "impresa" | "celular" | "firmado";

interface Visto {
  /** Con qué QR salió el último veredicto, y hasta cuándo se calla el pase. */
  qr: QrDelPase;
  hasta: number;
  /** Entró con la impresa, y falta leer la de su celular para que cuente. */
  falta: boolean;
  /** Desde cuándo muestra su celular sin firmar. */
  sinFirma: number | null;
}

/**
 * Silencia relecturas de cámara por identidad verificada, sin renovar la ventana al ignorarlas. A quien le `falta` leer la de su celular
 * el QR firmado no se le calla nunca, así cuenta enseguida; y al que todavía no trae la firma se lo espera un poco antes de leerlo. Al
 * revés no: quien pasa con el celular y lleva la impresa colgada recibe un solo veredicto.
 */
export function crearFiltroDeRelecturas() {
  const vistos = new Map<string, Visto>();

  return {
    ignorar(passId: string, desdeCamara: boolean, ahora: number, qr: QrDelPase = "celular"): boolean {
      const visto = vistos.get(passId);
      if (!desdeCamara || !visto) return false;
      if (visto.falta && qr === "firmado") return false;
      if (visto.falta && qr === "celular" && visto.qr === "impresa") {
        // Si no se lo ve hace rato, es otra vez: se lo vuelve a esperar.
        if (visto.sinFirma === null || ahora - visto.sinFirma >= VENTANA_MS) visto.sinFirma = ahora;
        return ahora - visto.sinFirma < FIRMA_MS;
      }
      return ahora < visto.hasta;
    },
    registrar(passId: string, kind: Verdict["kind"], desdeCamara: boolean, ahora: number, qr: QrDelPase = "celular", falta = false): void {
      if (!desdeCamara || kind === "no") return;
      for (const [id, { hasta, falta: espera }] of vistos) {
        if (hasta <= ahora && !espera) vistos.delete(id);
      }
      vistos.set(passId, { qr, hasta: ahora + VENTANA_MS, falta, sinFirma: null });
    },
  };
}
