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
import { BUSY, tryExclusive } from "../compartido.ts";
import { describeForLog } from "../log.ts";
import { ContractError, NETWORK_PASSPHRASE, keypairSigner } from "../stellar.ts";
import { ALREADY_SEEN, COUNTED, READINGS_PER_TX, presenceChain } from "./contrato.ts";
import {
  discardScannerKey,
  getEventGate,
  getEventPool,
  getScannerKey,
  hasCounted,
  hasReading,
  isOpen,
  listReadyPresences,
  listScannerKeys,
  markEventPool,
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
/** Un ledger, y cuántas veces se lo espera cuando el nodo todavía no sabe de un celular recién autorizado. */
const LEDGER_MS = 6_000;
const LEDGERS_TO_WAIT = 2;
/** Cuántas vueltas seguidas da quien tiene el turno. Con la fila entrando sin parar, sigue la lectura que venga. */
const MOST_ROUNDS = 8;

const seconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);
const isoOf = (at: number): string => new Date(at * 1000).toISOString();
const warn = (what: string, eventId: string, error: unknown) => console.warn(`[pozo] ${what} del evento ${eventId}: ${describeForLog(error)}`);

/**
 * Guarda una lectura para contarla, si el evento tiene un pozo abierto y las firmas son de ese puesto. `signed` es lo que
 * dijo verifyQrSignature, y quien llama ya comparó su cuenta y su contrato con los del pase. Nunca lanza.
 */
export async function noteReading(eventId: string, item: Pick<ScanItem, "action" | "clientId" | "passId" | "scannedAt" | "scannerId" | "proof">, signed: SignedPresence): Promise<"synced" | "rejected" | "retry"> {
  if (!item.proof) return "rejected";
  try {
    const [gate, pool] = await Promise.all([getEventGate(eventId), getEventPool(eventId)]);
    if (!gate?.contractId || !isOpen(pool) || signed.station !== pool.station) return "rejected";
    const reading = await checkProof({ networkPassphrase: NETWORK_PASSPHRASE, gate: gate.contractId }, signed, item.scannedAt, item.proof);
    if (!reading) return "rejected";
    if (item.action === "presence" && await hasCounted(eventId, item.passId)) return "synced";
    // Un celular nuevo por credencial, como mucho: en el evento de muestra cada uno le cuesta una transacción al servidor.
    if (!(await hasReading(eventId, item.passId))) await noteScannerKey(eventId, reading.scanner, item.scannerId);
    await savePresence(eventId, { clientId: item.clientId, passId: item.passId, scannerKey: reading.scanner, reading });
    return "synced";
  } catch (error) {
    warn("No se pudo guardar una lectura", eventId, error);
    return "retry";
  }
}

/**
 * Manda lo que se pueda contar y le cobra al pozo. Se llama después de contestar (al abrir o sincronizar la puerta, al
 * autorizar un celular y al abrir el pozo): sin nada pendiente solo mira la base. Nunca lanza, y de a uno por evento: a quien
 * entra mientras se cuenta a otra persona lo cuenta quien tiene el turno, que al soltarlo mira otra vez.
 * `owed`: ya se sabe que el pozo debe algo, de un cobro que se cortó. `ledgerMs` lo cambian las pruebas.
 */
export async function countPeople(eventId: string, { owed = false, ledgerMs = LEDGER_MS }: { owed?: boolean; ledgerMs?: number } = {}): Promise<void> {
  try {
    const [gate, pool] = await Promise.all([getEventGate(eventId), getEventPool(eventId)]);
    if (!gate?.contractId || !gate.poolContract || !isOpen(pool)) return;
    const { contractId, poolContract, autoAuthorize } = gate;
    /** Cada lectura se intenta una vez por llamada: la que la red no quiso contar espera a la próxima. */
    const tried = new Set<string>();
    for (let round = 0; round < MOST_ROUNDS; round++) {
      const owes = owed && round === 0;
      const left = (await listReadyPresences(eventId, { anyScanner: autoAuthorize })).filter(({ clientId }) => !tried.has(clientId));
      if (left.length === 0 && !owes) return;
      for (const { clientId } of left) tried.add(clientId);
      const turn = await tryExclusive(`presence:${eventId}`, async () => {
        if (autoAuthorize) {
          for (const { key, status } of await listScannerKeys(eventId)) if (status === "waiting") await authorizeScanner(eventId, key);
        }
        let { counted, unknown } = await sendReady(eventId, contractId);
        // Quien prueba el evento de muestra lee una vez y cierra la pestaña: puede no haber otro pedido que lo cuente.
        for (let i = 0; i < LEDGERS_TO_WAIT && unknown > 0; i++) {
          await new Promise((resolve) => setTimeout(resolve, ledgerMs));
          const again = await sendReady(eventId, contractId);
          counted += again.counted;
          unknown = again.unknown;
        }
        const paid = counted > 0 || owes ? await presenceChain().pool.settle(poolContract, pool.poolId) : null;
        if (paid) await markEventPool(eventId, { paidTx: paid.hash });
      });
      if (turn === BUSY) return;
    }
  } catch (error) {
    warn("No se pudo contar o cobrar lo pendiente", eventId, error);
  }
}

/** Por cuántas lecturas hay algo que cobrar, y cuántas son de un celular que el nodo todavía no conoce. */
interface Sent {
  counted: number;
  unknown: number;
}
const add = (a: Sent, b: Sent): Sent => ({ counted: a.counted + b.counted, unknown: a.unknown + b.unknown });

/** De a tandas, cada lectura una sola vez por vuelta. */
async function sendReady(eventId: string, gate: string): Promise<Sent> {
  const tried = new Set<string>();
  let sent: Sent = { counted: 0, unknown: 0 };
  for (;;) {
    const batch = (await listReadyPresences(eventId)).filter((p) => !tried.has(p.clientId)).slice(0, READINGS_PER_TX);
    if (batch.length === 0) return sent;
    for (const p of batch) tried.add(p.clientId);
    const late = batch.filter((p) => p.validUntil !== null && p.reading.at > seconds(p.validUntil));
    for (const p of late) await markPresence(p.clientId, { status: "invalid", code: KEY_EXPIRED, txHash: null });
    sent = add(sent, await sendBatch(eventId, gate, batch.filter((p) => !late.includes(p))));
  }
}

async function sendBatch(eventId: string, gate: string, batch: Presence[]): Promise<Sent> {
  let sent: Sent = { counted: 0, unknown: 0 };
  if (batch.length === 0) return sent;
  let answer: { codes: number[]; hash: string | null };
  try {
    answer = await presenceChain().gate.recordMany(gate, batch.map((p) => p.reading));
  } catch (error) {
    // Una firma que no cierra tira la tanda sin decir cuál es: van de a una. La red caída no es eso, y se reintenta después.
    if (!(error instanceof ContractError) || !/Error\(/.test(error.message)) throw error;
    if (batch.length === 1) {
      if (!/Error\(Crypto/.test(error.message)) throw error;
      await markPresence(batch[0]!.clientId, { status: "invalid", code: null, txHash: null });
      return sent;
    }
    for (const one of batch) sent = add(sent, await sendBatch(eventId, gate, [one]));
    return sent;
  }
  for (const [i, { clientId, passId }] of batch.entries()) {
    const code = answer.codes[i]!;
    if (code === UNKNOWN_KEY) {
      sent.unknown++;
      continue;
    }
    // "Ya contó" también es contar. Si acá no figuraba, es un envío que entró y se cortó antes de avisar: falta cobrarla.
    if (code === COUNTED || (code === ALREADY_SEEN && !(await hasCounted(eventId, passId)))) sent.counted++;
    await markPresence(clientId, { status: code === COUNTED || code === ALREADY_SEEN ? "counted" : "invalid", code, txHash: code === COUNTED ? answer.hash : null });
  }
  return sent;
}

// ---------- Autorizar y retirar celulares ----------

/** sponsor: los celulares los autoriza quien auspicia, con la llave de su celular. Acá no hay con qué firmar. */
export type ScannerResult = { ok: true } | { ok: false; error: "no_pool" | "not_found" | "closed" | "network" | "sponsor" };

/** Saca de la lista a un celular que espera y que nadie reconoce. Lo que leyó no cuenta. */
export async function discardScanner(eventId: string, key: string): Promise<ScannerResult> {
  return (await discardScannerKey(eventId, key)) ? { ok: true } : { ok: false, error: "not_found" };
}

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

/**
 * Un celular que quien organiza sacó de la Puerta deja también de contar: su ficha ya no vale, pero su firma seguiría valiendo en la red.
 * Si la plata la puso quien auspicia con su celular, retirarlo también le toca a esa persona.
 */
export async function retirePhone(eventId: string, scannerId: string): Promise<void> {
  try {
    for (const { key, scannerId: owner, status } of await listScannerKeys(eventId)) if (owner === scannerId && status === "active") await retireScanner(eventId, key);
  } catch (error) {
    warn("No se pudo retirar un celular sacado de la puerta", eventId, error);
  }
}

async function changeTerm(eventId: string, key: string, term: (pool: { createdAt: string }, closesAt: number) => { from: number; until: number; saved: number }): Promise<ScannerResult> {
  const [gate, pool] = await Promise.all([getEventGate(eventId), getEventPool(eventId)]);
  if (!gate?.contractId || !gate.closesAt || !isOpen(pool)) return { ok: false, error: "no_pool" };
  if (pool.heldBy === "phone") return { ok: false, error: "sponsor" };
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
