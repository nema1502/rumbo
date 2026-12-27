// In English: counting people for the sponsor's pool, apart from letting them in. Readings are stored, sent in batches once
// their scanner is authorized, and then the pool pays. If any of this fails, the person is already inside.
//
// Contar a la gente para el pozo de quien auspicia. Va aparte de la entrada: la lectura se guarda (noteReading) y se
// manda después de contestarle al escáner (countPeople), y que algo de acá falle nunca frena ni demora a nadie. Lo leído
// por un celular sin autorizar espera guardado hasta que quien organiza lo autorice.
import { Keypair } from "@stellar/stellar-sdk";
import type { ScanItem } from "../../lib/escaner-api.ts";
import { checkProof } from "../../lib/presencia-lectura.ts";
import type { SignedPresence } from "../../lib/qr-codec.ts";
import { tryExclusive } from "../compartido.ts";
import { describeForLog } from "../log.ts";
import { ContractError, NETWORK_PASSPHRASE, keypairSigner } from "../stellar.ts";
import { ALREADY_SEEN, COUNTED, READINGS_PER_TX, presenceChain } from "./contrato.ts";
import {
  getEventGate,
  getEventPool,
  getScannerKey,
  hasCounted,
  isOpen,
  listReadyPresences,
  listScannerKeys,
  markPresence,
  noteScannerKey,
  savePresence,
  setScannerTerm,
  sponsorSecret,
  type Presence,
} from "./tablas.ts";

/** El celular todavía no figura en la red: puede ser el nodo, que viene un ledger atrás de la autorización. Se vuelve a probar. */
const UNKNOWN_KEY = 102;
/** Se leyó después de retirar el celular. */
const KEY_EXPIRED = 104;
/** Lo que se le suma a la hora de retiro en la red, que no acepta una que ya pasó cuando la transacción entra. */
const RETIRE_MARGIN_SECONDS = 90;

const seconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);
const isoOf = (at: number): string => new Date(at * 1000).toISOString();
const warn = (what: string, eventId: string, error: unknown) => console.warn(`[pozo] ${what} del evento ${eventId}: ${describeForLog(error)}`);

/**
 * Guarda una lectura para contarla, si el evento tiene un pozo abierto y las firmas son de ese puesto. `signed` es lo que
 * dijo verifyQrSignature, y quien llama ya comparó su cuenta y su contrato con los del pase. Nunca lanza.
 */
export async function noteReading(eventId: string, item: Pick<ScanItem, "clientId" | "passId" | "scannedAt" | "scannerId" | "proof">, signed: SignedPresence): Promise<void> {
  if (!item.proof) return;
  try {
    const [gate, pool] = await Promise.all([getEventGate(eventId), getEventPool(eventId)]);
    if (!gate?.contractId || !isOpen(pool) || signed.station !== pool.station) return;
    const reading = await checkProof({ networkPassphrase: NETWORK_PASSPHRASE, gate: gate.contractId }, signed, item.scannedAt, item.proof);
    if (!reading) return;
    await noteScannerKey(eventId, reading.scanner, item.scannerId);
    await savePresence(eventId, { clientId: item.clientId, passId: item.passId, scannerKey: reading.scanner, reading });
  } catch (error) {
    warn("No se pudo guardar una lectura", eventId, error);
  }
}

/**
 * Manda lo que se pueda contar y le cobra al pozo. Se llama después de contestar (al abrir o sincronizar la puerta, al
 * autorizar un celular y al abrir el pozo): sin nada pendiente solo mira la base. Nunca lanza, y de a uno por evento.
 * `owed`: ya se sabe que el pozo debe algo, de un cobro que se cortó.
 */
export async function countPeople(eventId: string, { owed = false }: { owed?: boolean } = {}): Promise<void> {
  try {
    const [gate, pool] = await Promise.all([getEventGate(eventId), getEventPool(eventId)]);
    if (!gate?.contractId || !gate.poolContract || !isOpen(pool)) return;
    const { contractId, poolContract, autoAuthorize } = gate;
    await tryExclusive(`presence:${eventId}`, async () => {
      if (autoAuthorize) {
        for (const { key, status } of await listScannerKeys(eventId)) if (status === "waiting") await authorizeScanner(eventId, key);
      }
      if ((await sendReady(eventId, contractId)) > 0 || owed) await presenceChain().pool.settle(poolContract, pool.poolId);
    });
  } catch (error) {
    warn("No se pudo contar o cobrar lo pendiente", eventId, error);
  }
}

/** De a tandas, cada lectura una sola vez por vuelta. Devuelve por cuántas hay algo que cobrar. */
async function sendReady(eventId: string, gate: string): Promise<number> {
  const tried = new Set<string>();
  let counted = 0;
  for (;;) {
    const batch = (await listReadyPresences(eventId)).filter((p) => !tried.has(p.clientId)).slice(0, READINGS_PER_TX);
    if (batch.length === 0) return counted;
    for (const p of batch) tried.add(p.clientId);
    const late = batch.filter((p) => p.validUntil !== null && p.reading.at > seconds(p.validUntil));
    for (const p of late) await markPresence(p.clientId, { status: "invalid", code: KEY_EXPIRED, txHash: null });
    counted += await sendBatch(eventId, gate, batch.filter((p) => !late.includes(p)));
  }
}

async function sendBatch(eventId: string, gate: string, batch: Presence[]): Promise<number> {
  if (batch.length === 0) return 0;
  let answer: { codes: number[]; hash: string | null };
  try {
    answer = await presenceChain().gate.recordMany(gate, batch.map((p) => p.reading));
  } catch (error) {
    // Una firma que no cierra tira la tanda sin decir cuál es: van de a una. La red caída no es eso, y se reintenta después.
    if (!(error instanceof ContractError) || !/Error\(/.test(error.message)) throw error;
    if (batch.length === 1) {
      if (!/Error\(Crypto/.test(error.message)) throw error;
      await markPresence(batch[0]!.clientId, { status: "invalid", code: null, txHash: null });
      return 0;
    }
    let counted = 0;
    for (const one of batch) counted += await sendBatch(eventId, gate, [one]);
    return counted;
  }
  let counted = 0;
  for (const [i, { clientId, passId }] of batch.entries()) {
    const code = answer.codes[i]!;
    if (code === UNKNOWN_KEY) continue;
    // "Ya contó" también es contar. Si acá no figuraba, es un envío que entró y se cortó antes de avisar: falta cobrarla.
    if (code === COUNTED || (code === ALREADY_SEEN && !(await hasCounted(eventId, passId)))) counted++;
    await markPresence(clientId, { status: code === COUNTED || code === ALREADY_SEEN ? "counted" : "invalid", code, txHash: code === COUNTED ? answer.hash : null });
  }
  return counted;
}

// ---------- Autorizar y retirar celulares ----------

export type ScannerResult = { ok: true } | { ok: false; error: "no_pool" | "not_found" | "closed" | "network" };

/**
 * Deja que lo que lee ese celular cuente, hasta que cierre la puerta. Vale desde que se abrió el pozo: así cuenta también
 * lo que leyó antes de que lo autorizaran. Lo firma la cuenta de quien auspicia. Después hay que llamar a countPeople.
 */
export async function authorizeScanner(eventId: string, key: string): Promise<ScannerResult> {
  return changeTerm(eventId, key, (pool, closesAt) => ({ from: seconds(pool.createdAt), until: closesAt, saved: closesAt }));
}

/** Lo que lea de ahora en más ese celular no cuenta. Lo que ya leyó, sí. */
export async function retireScanner(eventId: string, key: string): Promise<ScannerResult> {
  const now = Math.floor(Date.now() / 1000);
  return changeTerm(eventId, key, (pool) => ({ from: seconds(pool.createdAt), until: now + RETIRE_MARGIN_SECONDS, saved: now }));
}

async function changeTerm(eventId: string, key: string, term: (pool: { createdAt: string }, closesAt: number) => { from: number; until: number; saved: number }): Promise<ScannerResult> {
  const [gate, pool] = await Promise.all([getEventGate(eventId), getEventPool(eventId)]);
  if (!gate?.contractId || !gate.closesAt || !isOpen(pool)) return { ok: false, error: "no_pool" };
  if (!(await getScannerKey(eventId, key))) return { ok: false, error: "not_found" };
  if (Date.parse(gate.closesAt) <= Date.now()) return { ok: false, error: "closed" };
  const { from, until, saved } = term(pool, seconds(gate.closesAt));
  try {
    const sponsor = keypairSigner(Keypair.fromSecret(await sponsorSecret(eventId)));
    const { hash } = await presenceChain().gate.setKey(gate.contractId, { station: pool.station, key, from, until }, sponsor);
    await setScannerTerm(eventId, key, { from: isoOf(from), until: isoOf(saved), txHash: hash });
    return { ok: true };
  } catch (error) {
    warn("No se pudo cambiar un celular de la puerta", eventId, error);
    return { ok: false, error: "network" };
  }
}
