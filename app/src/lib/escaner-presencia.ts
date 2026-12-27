// In English: what the scanner of a two-signature gate adds: its own signature on each reading, and the line that says
// whether that person counts for the sponsor. None of it changes the verdict.
//
// Lo que suma el escáner de una puerta de dos firmas: su firma en cada lectura, y la línea que dice si esa persona cuenta
// para el auspicio. Nada de esto cambia el veredicto: si algo falla, la lectura va a la cola como siempre.
import type { QueueEntry } from "./cola.ts";
import type { ScanGate, ScanSnapshot } from "./escaner-api.ts";
import { deviceKey } from "./llave-dispositivo.ts";
import { deviceLetters, proveReading, type DeviceKey } from "./presencia-lectura.ts";
import { bytesToBase64url, parseQrPayload, type QrVerification, type SignedPresence } from "./qr-codec.ts";

/** La llave de este celular para la puerta del evento. Null si el puesto no es la Puerta o el evento no tiene puerta. */
export async function scannerKeyFor({ station, gate, event }: ScanSnapshot): Promise<DeviceKey | null> {
  return station.kind === "gate" && gate ? deviceKey(`puesto:${event.id}`) : null;
}

/** Lo que este celular dice de su llave en cada pedido. Sin llave, nada. */
export const scannerKeyField = (device: DeviceKey | null): { scannerKey?: string } => (device ? { scannerKey: bytesToBase64url(device.publicKey) } : {});

/**
 * Si vale la pena mirar una foto más nueva antes de decir que no: el QR lo firmó un celular y con lo que esta foto sabe de
 * la puerta no se lo pudo comprobar. Un escáner con datos viejos no deja afuera a nadie que tenga derecho a entrar.
 */
export const needsNewerGate = (verification: QrVerification, qr: string): boolean =>
  !verification.ok && verification.reason === "bad_signature" && parseQrPayload(qr)?.via === "signed";

/** La lectura con la firma de este celular, si el QR lo firmó el de la persona. Si no, la misma. */
export async function withProof(entry: QueueEntry, gate: ScanGate | undefined, signed: SignedPresence | undefined, device: DeviceKey | null): Promise<QueueEntry> {
  if (!gate || !signed || !device) return entry;
  try {
    return { ...entry, proof: await proveReading({ networkPassphrase: gate.networkPassphrase, gate: gate.contract }, signed, entry.scannedAt, device) };
  } catch {
    return entry;
  }
}

/** Las seis letras de este celular, si espera que quien organiza lo autorice y ya hay un pozo para el que contar. */
export function waitingLetters(gate: ScanGate | undefined, device: DeviceKey | null): string | null {
  return device && gate && gate.station !== null && gate.key === "waiting" ? deviceLetters(bytesToBase64url(device.publicKey)) : null;
}

/** Si quien entró cuenta para el auspicio y, si no, de cuál de los dos celulares depende. Es el final de la clave del texto. */
export type SponsorNote = "cuenta" | "noCuentaPersona" | "noCuentaEscaner";

/** Null si no hay un pozo abierto: entonces no se dice nada. */
export function sponsorNote(gate: ScanGate | undefined, signed: SignedPresence | undefined, entry: Pick<QueueEntry, "proof">): SponsorNote | null {
  if (!gate || gate.station === null) return null;
  if (signed?.station !== gate.station) return "noCuentaPersona";
  return entry.proof && (gate.key === "active" || gate.key === "waiting") ? "cuenta" : "noCuentaEscaner";
}
