// In English: the attendee's phone in an event with a two-signature gate. It asks for its certificate once, and from then
// on it signs its own QR, offline too. While anything is missing, it shows the usual QR.
//
// El celular de quien asiste, en un evento con puerta de dos firmas: pide su certificado una vez, con señal, y desde ahí
// firma solo el QR de cada ventana. Mientras falte algo muestra el QR de siempre, con el que se entra igual.
import { deviceKey, type SavedDeviceKey } from "./llave-dispositivo.ts";
import type { PostJson } from "./escaner-anotar.ts";
import { postJson } from "./http.ts";
import { CERTIFICATE_BYTES, base32Decode, bytesToBase64url, constantTimeEqual, parseQrPayload } from "./qr-codec.ts";
import { buildLivePayload, buildSignedPayload, type LiveGate, type LiveGrant } from "./qr-live.ts";

const TIMEOUT_MS = 15_000;

/** Un celular con su llave y lo que el evento firmó sobre ella. */
export interface CertifiedPhone {
  key: SavedDeviceKey;
  certificate: string;
}

/** Si el certificado es de esa llave. Con el de otra el QR no valdría, y la persona quedaría afuera. */
function certifies(certificate: unknown, key: SavedDeviceKey): certificate is string {
  const bytes = typeof certificate === "string" ? base32Decode(certificate, CERTIFICATE_BYTES) : null;
  return bytes !== null && constantTimeEqual(bytesToBase64url(bytes.slice(0, key.publicKey.length)), bytesToBase64url(key.publicKey));
}

/**
 * Este celular, ya certificado para esa credencial. "retry": no contestó el servidor, se prueba más tarde. Null: acá no
 * se puede (el navegador no guarda llaves, la credencial ya tiene cinco celulares, o es la copia guardada, que no lleva
 * la clave del enlace, `accessKey`).
 */
export async function certifiedPhone(passId: string, account: string, accessKey: string, post: PostJson = postJson): Promise<CertifiedPhone | "retry" | null> {
  const key = await deviceKey(`pase:${passId}:${account}`);
  if (!key) return null;
  if (certifies(key.certificate, key)) return { key, certificate: key.certificate };
  if (!accessKey) return null;
  try {
    const { status, data } = await post<{ certificate?: string }>(`/api/pase/${passId}/llave`, { k: accessKey, publicKey: bytesToBase64url(key.publicKey) }, TIMEOUT_MS);
    if (status >= 500) return "retry";
    if (status !== 200 || !certifies(data?.certificate, key)) return null;
    await key.saveCertificate(data.certificate).catch(() => undefined);
    return { key, certificate: data.certificate };
  } catch {
    return "retry";
  }
}

/** El QR de este instante: firmado por el celular si hay puesto que cuente y certificado; si no, o si algo falla, el de siempre. */
export async function currentPayload(grant: LiveGrant, gate: LiveGate | undefined, phone: CertifiedPhone | null, nowMs: number): Promise<string> {
  if (phone && gate && gate.station !== null) {
    try {
      const signed = await buildSignedPayload(grant.passId, gate, gate.station, phone.key, phone.certificate, nowMs);
      if (parseQrPayload(signed)) return signed;
    } catch {
      /* este celular no pudo firmar */
    }
  }
  return buildLivePayload(grant, nowMs);
}
