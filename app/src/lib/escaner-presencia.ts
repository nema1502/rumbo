// In English: what the scanner of a two-signature gate adds: checking that a signed QR belongs to the pass it names, its own
// signature on each reading, and the line that says whether that person counts for the sponsor.
//
// Lo que suma el escáner de una puerta de dos firmas: mirar que el QR firmado sea del pase que dice, su firma en cada
// lectura, y la línea que dice si esa persona cuenta para el auspicio. Si algo falla, la lectura va a la cola como siempre.
import { nuevaEntrada, type QueueEntry, type ScanSession } from "./cola.ts";
import { accountTag, isRevoked, type ScanGate, type ScanSnapshot } from "./escaner-api.ts";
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

/**
 * Si el QR firmado dice ser de un pase que no es el suyo. El celular firma con su cuenta y el número de pase va sin firmar:
 * cambiándolo, una sola credencial haría entrar a cualquiera, y sin señal. El pase que está en la foto tiene que ser de esa
 * cuenta. Uno que no está puede ser de alguien que se inscribió después, y vale si esa cuenta no tiene otro pase, no se dio
 * de baja y este celular (`read`, su cola) no la leyó ya con otro número. Los stands no saben de quién es cada cuenta: ahí lo
 * mira el servidor.
 */
export function claimsAnotherPass(verification: QrVerification, { station, passes }: Pick<ScanSnapshot, "station" | "passes">, read: readonly QueueEntry[]): boolean {
  if (!verification.ok || !verification.signed || station.kind === "stand") return false;
  const { passId, signed } = verification;
  if (isRevoked(station, passId)) return false;
  const tag = accountTag(signed.account);
  const pass = passes.find((p) => p.id === passId);
  if (pass) return pass.accountTag !== tag;
  if (isRevoked(station, tag) || passes.some((p) => p.accountTag === tag)) return true;
  return read.some((entry) => {
    const before = entry.passId !== passId && entry.qr ? parseQrPayload(entry.qr) : null;
    return before?.via === "signed" && before.signed.account === signed.account;
  });
}

/** Si lo que lee este celular puede contar: hay un pozo abierto, le queda lugar y a este celular no lo retiraron. */
export const canCount = (gate: ScanGate | undefined, device: DeviceKey | null): boolean =>
  gate !== undefined && gate.station !== null && !gate.full && gate.key !== "retired" && device !== null;

/**
 * Si a ese pase le falta leer la de su celular para contar: entró con la impresa, y este celular (`read`, su cola) todavía no leyó la otra.
 * "here": la impresa se la leyó este mismo, y su pantalla pidió la del celular. "elsewhere": la leyó otro, y lo dice la foto.
 */
export function awaitsPhone(passId: string, passes: ScanSnapshot["passes"], read: readonly QueueEntry[]): "here" | "elsewhere" | null {
  const previous = read.filter((e) => e.passId === passId && e.status !== "rejected");
  if (previous.some((e) => e.action === "presence")) return null;
  if (previous.some((e) => e.action === "checkin" && e.qr && parseQrPayload(e.qr)?.via === "printed")) return "here";
  return passes.find((p) => p.id === passId)?.printedEntry ? "elsewhere" : null;
}

/** Una segunda lectura amarilla puede contar, pero no es otra entrada, ni siquiera en la cola sin señal. */
export async function rereadPrinted(session: ScanSession, verification: QrVerification, qr: string, at: number, device: DeviceKey | null, read: readonly QueueEntry[]): Promise<QueueEntry | null> {
  const { station, gate, passes, event } = session.snapshot;
  if (station.kind !== "gate" || !gate || !device || !canCount(gate, device)) return null;
  if (!verification.ok || !verification.signed || verification.signed.station !== gate.station) return null;
  const { passId, signed } = verification;
  if (!awaitsPhone(passId, passes, read)) return null;
  const entry = nuevaEntrada({ eventId: event.id, stationId: station.id, code: session.code, token: session.token,
    action: "presence", passId, benefitId: null, scannerId: session.scannerId, qr, at });
  const reading = await withProof(entry, gate, signed, device);
  return reading.proof ? reading : null;
}

/** La lectura con la firma de este celular, si el QR lo firmó el de la persona. Si no, la misma. */
export async function withProof(entry: QueueEntry, gate: ScanGate | undefined, signed: SignedPresence | undefined, device: DeviceKey | null): Promise<QueueEntry> {
  if (!gate || !signed || !device) return entry;
  try {
    return { ...entry, proof: await proveReading({ networkPassphrase: gate.networkPassphrase, gate: gate.contract }, signed, entry.scannedAt, device) };
  } catch {
    return entry;
  }
}

/**
 * Si lo que lea este celular cuenta recién cuando lo autoricen. "none" también: la foto es de antes de que el servidor
 * supiera de su llave, por ejemplo la primera si después se fue la señal.
 */
const awaitsApproval = (gate: ScanGate): boolean => gate.key === "waiting" || gate.key === "none";

/** Las seis letras de este celular, si espera que lo autoricen y ya hay un pozo para el que contar. */
export function waitingLetters(gate: ScanGate | undefined, device: DeviceKey | null): string | null {
  return device && gate && gate.station !== null && awaitsApproval(gate) ? deviceLetters(bytesToBase64url(device.publicKey)) : null;
}

/** Si quien entró cuenta para el auspicio y, si no, por qué. "releer": entró con la impresa, y falta leer la de su celular. Es el final de la clave del texto. */
export type SponsorNote = "cuenta" | "cuentaAlAutorizar" | "completo" | "releer" | "noCuentaPersona" | "noCuentaEscaner";

/** Null si no hay un pozo abierto: entonces no se dice nada. `canReread`: entró con la impresa, y este celular la puede contar (canCount). */
export function sponsorNote(gate: ScanGate | undefined, signed: SignedPresence | undefined, entry: Pick<QueueEntry, "proof">, canReread = false): SponsorNote | null {
  if (!gate || gate.station === null) return null;
  if (gate.full) return "completo";
  if (signed?.station !== gate.station) return canReread ? "releer" : "noCuentaPersona";
  if (!entry.proof || gate.key === "retired") return "noCuentaEscaner";
  return awaitsApproval(gate) ? "cuentaAlAutorizar" : "cuenta";
}
