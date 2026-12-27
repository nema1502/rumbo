// In English: what the phones get to know about the gate. The scanner, to check the QR that a phone signs; the pass, to
// have its phone sign it; and the certificate that ties that phone to its account.
//
// Lo que los celulares saben de la puerta de su evento. El escáner, con qué comprobar el QR que firma un celular y si
// el suyo cuenta; la credencial, qué tiene que firmar; y el certificado, con el que el evento dice de qué cuenta es la
// llave de un celular. En un evento sin puerta, los tres contestan que no hay.
import type { ScanGate } from "../../lib/escaner-api.ts";
import { parseDeviceKey } from "../../lib/presencia-lectura.ts";
import { gateCertificateMessage } from "../../lib/presencia-mensajes.ts";
import { base32Encode } from "../../lib/qr-codec.ts";
import type { LiveGate } from "../../lib/qr-live.ts";
import { getEventQrKeys } from "../qr-keys.ts";
import { signWithSeed } from "../qr.ts";
import type { PassView } from "../repo.ts";
import { NETWORK_PASSPHRASE } from "../stellar.ts";
import { addPhoneKey, gateOfPass, getEventGate, getEventPool, getScannerKey, isOpen, listGatePasses, noteScannerKey } from "./tablas.ts";

/** El puesto que cuenta a la gente del evento, o null si no hay un pozo abierto. */
async function countingStation(eventId: string): Promise<number | null> {
  const pool = await getEventPool(eventId);
  return isOpen(pool) ? pool.station : null;
}

/** La puerta, para la foto de un escáner. `door` solo en el puesto Puerta, el único que cuenta. */
export async function scanGate(eventId: string, door: { scannerKey: unknown } | null): Promise<ScanGate | undefined> {
  const gate = await getEventGate(eventId);
  if (!gate?.contractId) return undefined;
  const key = door && parseDeviceKey(door.scannerKey) ? await getScannerKey(eventId, String(door.scannerKey)) : null;
  return {
    contract: gate.contractId,
    networkPassphrase: NETWORK_PASSPHRASE,
    passes: await listGatePasses(eventId),
    station: door ? await countingStation(eventId) : null,
    key: key?.status ?? "none",
  };
}

/** Anota la llave de un celular que abre la puerta o sincroniza desde ella. Sin puerta, o con algo que no es una llave, nada. */
export async function registerScanner(eventId: string, key: unknown, scannerId: string): Promise<void> {
  if (parseDeviceKey(key) && (await getEventGate(eventId))?.contractId) await noteScannerKey(eventId, String(key), scannerId);
}

type PassRef = Pick<PassView, "contractId"> & { pass: Pick<PassView["pass"], "id" | "eventId" | "account"> };

/** La puerta, para la credencial. Sin ella, la credencial es la de siempre. */
export async function liveGate({ pass, contractId }: PassRef): Promise<LiveGate | undefined> {
  const contract = contractId && pass.account ? await gateOfPass(contractId) : null;
  if (!contract) return undefined;
  return { contract, networkPassphrase: NETWORK_PASSPHRASE, pass: contractId!, account: pass.account!, station: await countingStation(pass.eventId) };
}

export type CertifyResult = { ok: true; certificate: string } | { ok: false; error: "invalid" | "no_gate" | "too_many" };

/** Certifica la llave de un celular para esa credencial: la llave y la firma del evento, en base32, como van en el QR. */
export async function certifyPhone(view: PassRef, publicKey: unknown): Promise<CertifyResult> {
  const phone = parseDeviceKey(publicKey);
  if (!phone) return { ok: false, error: "invalid" };
  const gate = await liveGate(view);
  if (!gate) return { ok: false, error: "no_gate" };
  if (!(await addPhoneKey(view.pass.id, String(publicKey)))) return { ok: false, error: "too_many" };
  const { privateKey } = await getEventQrKeys(view.pass.eventId);
  const signature = signWithSeed(privateKey, gateCertificateMessage({ networkPassphrase: gate.networkPassphrase, gate: gate.contract }, gate.account, gate.pass, phone));
  return { ok: true, certificate: base32Encode(new Uint8Array([...phone, ...signature])) };
}
