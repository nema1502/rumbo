// Hablar con Solana: la conexión (inyectable en las pruebas), la llave del servidor, las direcciones derivadas
// y una sola función que arma, firma, manda y confirma una transacción, con reintentos cortos ante errores de red.
import { createHash, randomInt } from "node:crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  SendTransactionError,
  Transaction,
  type Finality,
  type Signer,
  type TransactionInstruction,
} from "@solana/web3.js";
import type { SubmitHooks } from "../stellar.ts";

export const COMMITMENT: Finality = "confirmed";
export const DEFAULT_SOLANA_RPC_URL = "https://api.devnet.solana.com";

/** Lo que la capa usa de una Connection. Las pruebas ponen una de mentira con estos mismos métodos. */
export type SolanaRpc = Pick<
  Connection,
  | "getGenesisHash"
  | "getMinimumBalanceForRentExemption"
  | "getAccountInfo"
  | "getMultipleAccountsInfo"
  | "getBalance"
  | "getLatestBlockhash"
  | "sendRawTransaction"
  | "confirmTransaction"
  | "getSignatureStatuses"
  | "getSignaturesForAddress"
  | "getTransaction"
  | "getTokenAccountBalance"
>;

type Cluster = "devnet" | "testnet";
interface Network {
  connection: SolanaRpc;
  cluster?: Cluster;
  verification?: Promise<void>;
}

declare global {
  // Next puede cargar la instrumentación y las rutas en módulos distintos de la misma instancia.
  // eslint-disable-next-line no-var
  var __rumboSolanaNetwork: Network | undefined;
}
const rentCache = new Map<number, number>();

/** Pone la conexión (una de mentira en las pruebas) o, con null, vuelve a la de verdad. */
export function setSolanaConnection(conn: SolanaRpc | null): void {
  globalThis.__rumboSolanaNetwork = conn ? { connection: conn } : undefined;
  rentCache.clear();
}

export function solanaRpcUrl(): string {
  return (process.env.SOLANA_RPC_URL ?? "").trim() || DEFAULT_SOLANA_RPC_URL;
}

/** El nodo contestó, y es de otra red: ahí no se opera. Que no conteste es distinto, porque pasa. */
export class OtherSolanaNetwork extends Error {}

/** Lo que se espera al nodo. La respuesta es una sola para todos los pedidos: sin tope, uno colgado los frenaba a todos. */
const GENESIS_TIMEOUT_MS = 5000;

async function readGenesis(connection: SolanaRpc): Promise<string> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("el nodo no contestó")), GENESIS_TIMEOUT_MS);
  });
  try {
    return await Promise.race([connection.getGenesisHash(), late]);
  } catch {
    throw new Error("Solana: no se pudo comprobar el bloque génesis del RPC.");
  } finally {
    clearTimeout(timer);
  }
}

async function verifyGenesis(network: Network): Promise<void> {
  const hash = await readGenesis(network.connection);
  if (hash === "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") network.cluster = "devnet";
  else if (hash === "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY") network.cluster = "testnet";
  else throw new OtherSolanaNetwork("Solana: el bloque génesis del RPC no corresponde a devnet ni a testnet. Revisá SOLANA_RPC_URL.");
}

/** Una comprobación por conexión, compartida entre pedidos simultáneos. */
export async function assertSolanaTestnet(): Promise<void> {
  const network: Network = globalThis.__rumboSolanaNetwork ??= {
    connection: new Connection(solanaRpcUrl(), { commitment: COMMITMENT }),
  };
  const verification = network.verification ??= verifyGenesis(network);
  try {
    await verification;
  } catch (error) {
    if (network.verification === verification) delete network.verification;
    throw error;
  }
  if (network !== globalThis.__rumboSolanaNetwork) throw new Error("Solana: cambió la conexión durante la verificación.");
}

export function solanaCluster(): Cluster | undefined {
  return globalThis.__rumboSolanaNetwork?.cluster;
}

export function isTestCluster(): boolean {
  return solanaCluster() !== undefined;
}

export function getSolanaConnection(): SolanaRpc {
  const network = globalThis.__rumboSolanaNetwork;
  if (!network?.cluster) throw new Error("Solana: falta verificar el bloque génesis del RPC.");
  return network.connection;
}

let serverCache: { raw: string; keypair: Keypair } | null = null;

/** La llave del servidor: SOLANA_SECRET_KEY, el JSON con los 64 bytes (el formato de la CLI de Solana). */
export function serverKeypair(): Keypair {
  const raw = (process.env.SOLANA_SECRET_KEY ?? "").trim();
  if (!raw) throw new Error("Falta SOLANA_SECRET_KEY (el JSON con los 64 bytes de la llave del servidor).");
  if (serverCache?.raw === raw) return serverCache.keypair;
  let bytes: unknown;
  try {
    bytes = JSON.parse(raw);
  } catch {
    throw new Error("SOLANA_SECRET_KEY tiene que ser un JSON con 64 números (el formato de la CLI de Solana).");
  }
  if (!Array.isArray(bytes) || bytes.length !== 64) throw new Error("SOLANA_SECRET_KEY tiene que tener 64 bytes.");
  const keypair = Keypair.fromSecretKey(Uint8Array.from(bytes as number[]));
  serverCache = { raw, keypair };
  return keypair;
}

/** Lo mínimo para que una cuenta de `space` bytes no pague alquiler (en una cuenta vacía son 890880 lamports). */
export async function rentExempt(space: number): Promise<number> {
  const cached = rentCache.get(space);
  if (cached !== undefined) return cached;
  const value = await getSolanaConnection().getMinimumBalanceForRentExemption(space, COMMITMENT);
  rentCache.set(space, value);
  return value;
}

// ---------- Base58, hashes y direcciones derivadas ----------

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function encodeBase58(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = "";
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  return "1".repeat(zeros) + out;
}

export function sha256(text: string | Uint8Array): Buffer {
  return createHash("sha256").update(text).digest();
}

/** Las primeras 32 letras de base58(sha256(texto)): una seed válida para createAccountWithSeed (32 como máximo). */
export function seedFrom(text: string): string {
  return encodeBase58(sha256(text)).slice(0, 32);
}

/** 32 letras al azar (la seed del registro de un tipo). */
export function randomSeed(): string {
  let out = "";
  for (let i = 0; i < 32; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/** Lo mismo que PublicKey.createWithSeed, pero sincrónico: sha256(base, seed, dueño). */
export function deriveWithSeed(base: PublicKey, seed: string, owner: PublicKey): PublicKey {
  return new PublicKey(sha256(Buffer.concat([base.toBuffer(), Buffer.from(seed, "utf8"), owner.toBuffer()])));
}

// ---------- Mandar una transacción ----------

/** Las esperas entre reintentos ante un error de red (las pruebas las ponen en cero). */
export const SOLANA_RETRY_DELAYS_MS: number[] = [400, 1000, 2000];

/** La red rechazó la transacción por su contenido (no por la red): no tiene sentido reintentarla igual. */
export class SolanaTxError extends Error {
  readonly logs: string[] | null;
  constructor(message: string, logs: string[] | null = null) {
    super(message);
    this.name = "SolanaTxError";
    this.logs = logs;
  }
}

const NETWORK_RE = /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket|network|timed? ?out|429|Too Many Requests|502|503|504|Bad Gateway|Service Unavailable|block ?height exceeded|Blockhash not found|was not confirmed in|Minimum context slot/i;

/** Si el error es de la red (vale reintentar con blockhash nuevo) y no de la transacción. */
export function isNetworkError(error: unknown): boolean {
  if (error instanceof SolanaTxError) return false;
  if (error instanceof SendTransactionError) return /Blockhash not found|Minimum context slot/i.test(error.message);
  const name = (error as { name?: string } | null)?.name ?? "";
  if (/TransactionExpired/.test(name)) return true;
  const message = error instanceof Error ? error.message : String(error);
  if (/Simulation failed|custom program error|already in use|insufficient|prior credit/i.test(message)) return false;
  return NETWORK_RE.test(message);
}

export function errorLogs(error: unknown): string[] | null {
  if (error instanceof SolanaTxError) return error.logs;
  const logs = (error as { logs?: unknown } | null)?.logs;
  if (Array.isArray(logs)) return logs.map(String);
  const txLogs = (error as { transactionLogs?: unknown } | null)?.transactionLogs;
  return Array.isArray(txLogs) ? txLogs.map(String) : null;
}

/** Si el servidor se quedó sin SOL para las comisiones o las cuentas nuevas. */
export function isOutOfFunds(error: unknown): boolean {
  const text = `${error instanceof Error ? error.message : String(error)} ${(errorLogs(error) ?? []).join(" ")}`;
  return /no record of a prior credit|insufficient (lamports|funds)|InsufficientFundsForFee|InsufficientFundsForRent/i.test(text);
}

export interface Sent {
  signature: string;
  slot: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** El slot más alto que este proceso vio confirmado: las lecturas y los preflight no van a un nodo más atrasado. */
let lastSlot = 0;
export function lastConfirmedSlot(): number {
  return lastSlot;
}
function seen(sent: Sent): Sent {
  if (sent.slot > lastSlot) lastSlot = sent.slot;
  return sent;
}

/** De las firmas que ya se mandaron, la primera que entró (confirmada), si alguna. */
async function landed(signatures: string[]): Promise<Sent | null> {
  if (signatures.length === 0) return null;
  try {
    const { value } = await getSolanaConnection().getSignatureStatuses(signatures, { searchTransactionHistory: true });
    for (let i = 0; i < signatures.length; i++) {
      const s = value[i];
      if (s && !s.err && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return { signature: signatures[i]!, slot: s.slot };
    }
  } catch {
    /* si la red tampoco contesta esto, sigue el reintento */
  }
  return null;
}

/**
 * Arma la transacción (paga el primer firmante, el servidor), la firma, avisa la firma por hooks.onSubmitted, la
 * manda y espera la confirmación. Con un error de red reintenta hasta tres veces con blockhash nuevo; antes de cada
 * reintento (y antes de dar por perdida una que la red rechazó) mira si alguna de las firmas anteriores ya entró:
 * una inscripción cuya respuesta se cortó no se cobra dos veces ni se informa como repetida.
 */
export async function sendInstructions(instructions: TransactionInstruction[], signers: Signer[], hooks: SubmitHooks = {}): Promise<Sent> {
  const conn = getSolanaConnection();
  const payer = signers[0];
  if (!payer) throw new Error("Hace falta al menos un firmante (el servidor paga).");
  const attempts: string[] = [];
  for (let attempt = 0; ; attempt++) {
    if (attempt > 0) {
      const prior = await landed(attempts);
      if (prior) return seen(prior);
    }
    try {
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash(COMMITMENT);
      const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight }).add(...instructions);
      tx.sign(...signers);
      const raw = tx.serialize();
      const signature = encodeBase58(tx.signature!);
      attempts.push(signature);
      await hooks.onSubmitted?.(signature);
      await conn.sendRawTransaction(raw, { preflightCommitment: COMMITMENT, maxRetries: 5, ...(lastSlot > 0 ? { minContextSlot: lastSlot } : {}) });
      const confirmation = await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, COMMITMENT);
      if (confirmation.value.err) throw new SolanaTxError(`La transacción ${signature} falló en la cadena: ${JSON.stringify(confirmation.value.err)}`);
      return seen({ signature, slot: confirmation.context.slot });
    } catch (error) {
      if (isNetworkError(error) && attempt < SOLANA_RETRY_DELAYS_MS.length) {
        await sleep(SOLANA_RETRY_DELAYS_MS[attempt] ?? 0);
        continue;
      }
      if (attempts.length > 1 || isNetworkError(error)) {
        const prior = await landed(attempts.slice(0, isNetworkError(error) ? attempts.length : -1));
        if (prior) return seen(prior);
      }
      throw error;
    }
  }
}
