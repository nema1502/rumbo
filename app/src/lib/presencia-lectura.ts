// In English: the scanner's signature over a reading. The phone makes it without a network, and the server checks it before
// it sends the reading to the gate contract.
//
// La firma del celular que lee, para que la puerta cuente a la persona: el escáner la hace sin red (proveReading) y el
// servidor la comprueba antes de mandarla (checkProof). Los dos arman los mismos bytes a partir del QR leído y de la
// hora de la lectura, así que por la red viaja solo la llave y la firma.
import { sha256 } from "@noble/hashes/sha2.js";
import { ed25519Verify } from "./ed25519.ts";
import { readingMessage, readingSeconds, type GateScope } from "./presencia-mensajes.ts";
import { ED25519_KEY_BYTES, ED25519_SIGNATURE_BYTES, base32Encode, base64urlToBytes, bytesToBase64url, type SignedPresence } from "./qr-codec.ts";

/** Una llave Ed25519 que nació en este celular y no sale de él. */
export interface DeviceKey {
  publicKey: Uint8Array;
  sign(message: Uint8Array): Promise<Uint8Array>;
}

/** Lo que el escáner agrega a una lectura: su llave y su firma, en base64url. */
export interface ScanProof {
  key: string;
  signature: string;
}

/** Una lectura con sus tres firmas, como la pide la puerta. Llaves y firmas en base64url, `at` en segundos. */
export interface SignedReading {
  pass: string;
  attendee: string;
  phone: string;
  certSig: string;
  window: number;
  phoneSig: string;
  station: number;
  scanner: string;
  at: number;
  scannerSig: string;
}

const message = (scope: GateScope, visit: SignedPresence, scannedAt: string): Uint8Array => readingMessage(scope, { ...visit, at: readingSeconds(scannedAt) });

/** Firma "yo leí a esta persona, en este puesto, a esta hora". `scannedAt` es la hora con que la lectura va a la cola. */
export async function proveReading(scope: GateScope, visit: SignedPresence, scannedAt: string, device: DeviceKey): Promise<ScanProof> {
  return { key: bytesToBase64url(device.publicKey), signature: bytesToBase64url(await device.sign(message(scope, visit, scannedAt))) };
}

/** Los bytes de un texto en base64url, o null si no son los que tienen que ser. Una sola forma de escribir cada llave. */
function exactBytes(text: unknown, length: number): Uint8Array | null {
  if (typeof text !== "string" || !/^[\w-]{1,100}$/.test(text)) return null;
  try {
    const bytes = base64urlToBytes(text);
    return bytes.length === length && bytesToBase64url(bytes) === text ? bytes : null;
  } catch {
    return null;
  }
}

/** La llave pública que manda un celular, o null si no tiene la forma. */
export const parseDeviceKey = (text: unknown): Uint8Array | null => exactBytes(text, ED25519_KEY_BYTES);
/** Lo mismo con una firma. */
export const parseDeviceSignature = (text: unknown): Uint8Array | null => exactBytes(text, ED25519_SIGNATURE_BYTES);

/** La lectura entera si la firma del escáner es de esa lectura; null si no. */
export async function checkProof(scope: GateScope, visit: SignedPresence, scannedAt: string, proof: ScanProof): Promise<SignedReading | null> {
  const key = parseDeviceKey(proof.key);
  const signature = parseDeviceSignature(proof.signature);
  if (!key || !signature || !(await ed25519Verify(key, message(scope, visit, scannedAt), signature))) return null;
  return {
    pass: visit.pass,
    attendee: visit.account,
    phone: bytesToBase64url(visit.phone),
    certSig: bytesToBase64url(visit.certificateSignature),
    window: visit.window,
    phoneSig: bytesToBase64url(visit.signature),
    station: visit.station,
    scanner: proof.key,
    at: readingSeconds(scannedAt),
    scannerSig: proof.signature,
  };
}

/** Las seis letras con que se compara un celular con el que figura en el panel. Salen de su llave. */
export function deviceLetters(key: string): string {
  return base32Encode(sha256(base64urlToBytes(key))).slice(0, 6);
}
