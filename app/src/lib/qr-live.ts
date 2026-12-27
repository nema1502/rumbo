// El QR que rota, del lado de quien asiste. El servidor le entrega a la credencial, al abrirla con conexión,
// lo que necesita (la clave de ESA credencial y su certificado, src/server/qr.ts: buildLiveGrant). Después
// el celular arma solo un QR nuevo cada 20 segundos, sin red: firma la ventana de tiempo con la clave de la
// credencial y la une al certificado. Una captura de pantalla vale lo que dura su ventana y la siguiente.
import { ed25519Sign } from "./ed25519.ts";
import type { DeviceKey } from "./presencia-lectura.ts";
import { hereMessage } from "./presencia-mensajes.ts";
import { base64urlToBytes, joinLivePayload, joinSignedPayload, windowMessage, windowOf } from "./qr-codec.ts";

/** Lo que la credencial sabe de la puerta de su evento. Con el puesto y un certificado, el QR lo firma el celular. */
export interface LiveGate {
  /** El contrato de la puerta. */
  contract: string;
  networkPassphrase: string;
  /** El contrato de la entrada de esta persona. */
  pass: string;
  /** La cuenta de esta persona. */
  account: string;
  /** El puesto que cuenta a la gente. Null si todavía no hay pozo: se muestra el QR de siempre. */
  station: number | null;
}

/** Lo que recibe el celular de la persona para armar el QR de su credencial. */
export interface LiveGrant {
  passId: string;
  /** La clave privada de esta credencial (semilla Ed25519, 32 bytes) en base64url. Solo sirve para este pase. */
  seed: string;
  /** La clave pública de la credencial y la firma del evento sobre ella y sobre el pase (96 bytes) en base32. */
  certificate: string;
  /** Solo si la entrada es de un evento con puerta. */
  gate?: LiveGate;
}

/** El contenido del QR que corresponde a un instante (milisegundos desde 1970). */
export async function buildLivePayload(grant: LiveGrant, nowMs: number): Promise<string> {
  const window = windowOf(nowMs);
  const signature = await ed25519Sign(base64urlToBytes(grant.seed), windowMessage(grant.passId, window));
  return joinLivePayload(grant.passId, window, grant.certificate, signature);
}

/**
 * El QR firmado por el celular, para ese puesto. `certificate` lo entrega el servidor una vez por celular (llave y
 * firma del evento, en base32).
 */
export async function buildSignedPayload(passId: string, gate: LiveGate, station: number, device: DeviceKey, certificate: string, nowMs: number): Promise<string> {
  const window = windowOf(nowMs);
  const { account } = gate;
  const signature = await device.sign(hereMessage({ networkPassphrase: gate.networkPassphrase, gate: gate.contract }, account, station, window));
  return joinSignedPayload(passId, { station, account, window, signature }, certificate);
}

/** Una diferencia de reloj menor que esto no se corrige: la tolera la ventana, y medirla con red tiene su propio error. */
const CLOCK_TOLERANCE_MS = 3000;

/**
 * Cuánto hay que sumarle al reloj de este aparato para tener la hora del servidor. Si el reloj está bien
 * (la diferencia es chica) devuelve 0; si está desfasado, la diferencia. Así un celular con la hora mal
 * puesta igual arma, o lee, el QR de la ventana que corresponde.
 */
export function clockOffset(serverMs: number, localMs: number): number {
  const diff = serverMs - localMs;
  // Una medida que no es un número (una respuesta rota, un reloj en infinito) no corrige nada.
  if (!Number.isFinite(diff)) return 0;
  return Math.abs(diff) > CLOCK_TOLERANCE_MS ? diff : 0;
}
