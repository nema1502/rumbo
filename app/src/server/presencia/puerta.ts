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
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { getEventQrKeys } from "../qr-keys.ts";
import { signWithSeed } from "../qr.ts";
import type { PassView } from "../repo.ts";
import { NETWORK_PASSPHRASE, fromStroops } from "../stellar.ts";
import { addPhoneKey, countedTx, gateOfPass, getEventGate, getEventPool, getScannerKey, hasCounted, isOpen, listGatePasses, noteScannerKey, presenceCounts } from "./tablas.ts";

/** La puerta, para la foto de un escáner. `door` solo en el puesto Puerta, el único que cuenta. */
export async function scanGate(eventId: string, door: { scannerKey: unknown } | null): Promise<ScanGate | undefined> {
  const gate = await getEventGate(eventId);
  if (!gate?.contractId) return undefined;
  const key = door && parseDeviceKey(door.scannerKey) ? await getScannerKey(eventId, String(door.scannerKey)) : null;
  const pool = door ? await getEventPool(eventId) : null;
  const open = isOpen(pool);
  return {
    contract: gate.contractId,
    networkPassphrase: NETWORK_PASSPHRASE,
    passes: await listGatePasses(eventId),
    station: open ? pool.station : null,
    // En el evento de muestra nadie espera: cuenta cualquiera que abra la puerta.
    key: door && gate.autoAuthorize && key?.status !== "retired" ? "active" : (key?.status ?? "none"),
    ...(open && (await presenceCounts(eventId)).counted >= pool.maxPeople ? { full: true } : {}),
    ...(open && pool.heldBy === "phone" ? { sponsorDecides: true as const } : {}),
    ...(gate.autoAuthorize ? { sample: true as const } : {}),
  };
}

/**
 * Anota la llave de un celular que abre la puerta o sincroniza desde ella. Sin puerta, o con algo que no es una llave, nada.
 * En el evento de muestra tampoco: el código es público y autorizar cuesta una transacción, así que ahí el celular se anota
 * recién cuando lee a alguien (noteReading).
 */
export async function registerScanner(eventId: string, key: unknown, scannerId: string, from?: string): Promise<void> {
  if (!parseDeviceKey(key)) return;
  const gate = await getEventGate(eventId);
  if (gate?.contractId && !gate.autoAuthorize) await noteScannerKey(eventId, String(key), scannerId, from);
}

type PassRef = Pick<PassView, "contractId"> & { pass: Pick<PassView["pass"], "id" | "eventId" | "account"> };

/** La puerta, para la credencial. Sin ella, la credencial es la de siempre. */
export async function liveGate({ pass, contractId }: PassRef): Promise<LiveGate | undefined> {
  const contract = contractId && pass.account ? await gateOfPass(contractId) : null;
  if (!contract) return undefined;
  const pool = await getEventPool(pass.eventId);
  return { contract, networkPassphrase: NETWORK_PASSPHRASE, pass: contractId!, account: pass.account!, station: isOpen(pool) ? pool.station : null };
}

/** Lo que la credencial le cuenta a quien ya contó para el auspicio. Los montos, en USDC. */
export interface CountedVisit {
  perPerson: number;
  maxPeople: number;
  /** La página del auspicio. */
  path: string;
  /** La transacción donde contó, en el explorador. Falta si no se sabe cuál fue. */
  txUrl?: string;
}

export async function countedVisit({ pass }: PassRef): Promise<CountedVisit | null> {
  if (!(await hasCounted(pass.eventId, pass.id))) return null;
  const [gate, pool, hash] = await Promise.all([getEventGate(pass.eventId), getEventPool(pass.eventId), countedTx(pass.eventId, pass.id)]);
  if (!gate?.poolContract || !isOpen(pool)) return null;
  const visit = { perPerson: fromStroops(pool.perPerson), maxPeople: pool.maxPeople, path: `/pozo/${gate.poolContract}/${pool.poolId}` };
  return hash ? { ...visit, txUrl: explorerUrl(reportNetwork(), "tx", hash) } : visit;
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
