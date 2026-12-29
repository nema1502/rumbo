// Lo que el celular lee del contrato de la votación en un nodo de Stellar, sin pasar por Rumbo: la lista de quienes se
// anotaron, y si su voto llegó. Son dos pedidos de lectura, así que va escrito a mano lo justo del formato de la red
// (XDR) en lugar de bajar el SDK entero, que pesa cientos de veces más. tests/voto-nodo.test.mjs lo compara con el SDK.
import { isBusyAnswer, isBusyStatus } from "../nodo-ocupado.ts";
import { timeLimit } from "../time-limit.ts";

/** El nodo público de la Stellar Development Foundation. Va escrito acá: si lo dijera el servidor, sería creerle igual. */
export const NODE_URL = "https://soroban-testnet.stellar.org";
const NODE_MAX_MS = 15_000;
/** Cuántos compromisos entran en una lectura sin pasarse del límite de la red. */
const LEAVES_PAGE = 256;

/** El nodo no contestó, o contestó algo que no se entiende: no se sabe qué hay en la red. */
export class NodeError extends Error {}

/** Lo que dice info() del contrato, y de cuándo es. */
export interface ChainBallot {
  pollId: string;
  root: string;
  enrolled: number;
  minEnrolled: number;
  closed: boolean;
  /** El número de cierre de la red en el que se leyó. */
  ledger: number;
}

// ---------- Escribir ----------

/** Un número de `size` bytes, el más pesado primero. */
function big(value: number | bigint, size = 4): number[] {
  const out: number[] = [];
  for (let n = BigInt(value), i = 0; i < size; i++, n >>= 8n) out.unshift(Number(n & 0xffn));
  return out;
}
/** Un texto: el largo, las letras y ceros hasta completar de a cuatro. */
function text(value: string): number[] {
  const bytes = [...new TextEncoder().encode(value)];
  return [...big(bytes.length), ...bytes, ...Array<number>(-bytes.length & 3).fill(0)];
}
const u32 = (value: number) => [...big(3), ...big(value)];
const u256 = (value: string) => [...big(11), ...big(BigInt(value), 32)];

const [CONTRACT, ACCOUNT] = [2 << 3, 6 << 3];
/**
 * Los 32 bytes de una dirección ("C..." o "G..."), que van entre el del tipo y los dos de control, o null. El control
 * se comprueba: sin eso, un mismo contrato tendría miles de direcciones, y el servidor podría darle una a cada persona.
 */
function addressKey(id: string, type: number): number[] | null {
  if (!/^[A-Z2-7]{56}$/.test(id)) return null;
  let bits = 0n;
  for (const letter of id) bits = (bits << 5n) | BigInt("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter));
  const bytes = big(bits, 35);
  let control = 0;
  for (const byte of bytes.slice(0, 33)) {
    control ^= byte << 8;
    for (let i = 0; i < 8; i++) control = ((control << 1) ^ (control & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return bytes[0] === type && bytes[33] === (control & 0xff) && bytes[34] === control >> 8 ? bytes.slice(1, 33) : null;
}
export const isContract = (id: string): boolean => addressKey(id, CONTRACT) !== null;

function contractAddress(id: string): number[] {
  const key = addressKey(id, CONTRACT);
  if (!key) throw new NodeError("la dirección no es de un contrato");
  return [...big(1), ...key];
}

/** Una transacción que llama a una función del contrato. Solo se simula: no lleva firma, y su cuenta de origen es la vacía. */
function readCall(contractId: string, fn: string, args: number[][]): number[] {
  const noAccount = [...big(0), ...big(0, 32)];
  const header = [...big(2), ...noAccount, ...big(100), ...big(1, 8), ...big(0), ...big(0)];
  const call = [...big(1), ...big(0), ...big(24), ...big(0), ...contractAddress(contractId), ...text(fn), ...big(args.length), ...args.flat()];
  // Sin autorizaciones, sin extensión y sin firmas.
  return [...header, ...call, ...big(0), ...big(0), ...big(0)];
}

/** Dónde guarda el contrato que un número de votante ya votó: DataKey::Used, en el almacenamiento persistente. */
function usedKey(contractId: string, nullifierHash: string): number[] {
  return [...big(6), ...contractAddress(contractId), ...big(16), ...big(1), ...big(2), ...big(15), ...text("Used"), ...u256(nullifierHash), ...big(1)];
}

const toBase64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/**
 * Mira el permiso que el servidor le da a firmar a la cuenta propia. Tiene que ser, entero, "anotar a esta cuenta con
 * este compromiso en esta votación": con otro compromiso votaría el servidor en su lugar, y podría ser hasta un pago.
 * Se lo arma de nuevo y se compara todo. Lo único que se toma de lo que vino es el número de un solo uso, el
 * vencimiento y con qué credencial entró (el contrato comprueba que sea del evento).
 */
export function checkEnrollEntry(entry: string, contractId: string, account: string, commitment: string): "ok" | "other_account" | "changed" {
  let came: number[];
  try {
    came = [...fromBase64(entry)];
  } catch {
    return "changed";
  }
  const [signer, once, pass] = [came.slice(12, 44), came.slice(44, 56), came.slice(124, 156)];
  const who = [...big(0), ...big(0), ...signer];
  const args = [...big(18), ...big(1), ...pass, ...big(18), ...who, ...u256(commitment)];
  // Con la firma vacía, y sin ningún otro permiso colgado al final.
  const expected = [...big(1), ...who, ...once, ...big(1), ...big(0), ...contractAddress(contractId), ...text("enroll"), ...big(3), ...args, ...big(0)];
  if (expected.join() !== came.join()) return "changed";
  return addressKey(account, ACCOUNT)?.join() === signer.join() ? "ok" : "other_account";
}

/**
 * Si un permiso pedido para otra cosa (la inscripción al evento) también anota en una votación, a la vista o colgado de
 * otra llamada. Con uno guardado de antes, el servidor votaría en lugar de esa persona. Lo que no se entiende, tampoco.
 */
export function authorizesEnroll(entry: string): boolean {
  try {
    return fromBase64(entry).join().includes(text("enroll").join());
  } catch {
    return true;
  }
}

// ---------- Leer ----------

/** Un valor del contrato: los números como texto decimal o number, las listas y los mapas armados, y lo demás salteado. */
function readValue(base64: string): unknown {
  const bytes = fromBase64(base64);
  let at = 0;
  const take = (size: number) => {
    if (at + size > bytes.length) throw new NodeError("la respuesta está cortada");
    return bytes.subarray(at, (at += size));
  };
  const int = (size = 4) => take(size).reduce((n, b) => (n << 8n) | BigInt(b), 0n);
  const count = () => Number(int());
  const list = () => (count() ? Array.from({ length: count() }, value) : []);
  function value(): unknown {
    const type = count();
    switch (type) {
      case 0: return count() === 1;
      case 3: return count();
      case 11: return String(int(32));
      case 15: {
        const size = count();
        const name = new TextDecoder().decode(take(size));
        take(-size & 3);
        return name;
      }
      case 16: return list();
      case 17: return Object.fromEntries(count() ? Array.from({ length: count() }, () => [value(), value()]) : []);
      // Una dirección: de cuenta (con un número más adelante) o de contrato. Acá no se usa.
      case 18: return void take(count() === 0 ? 36 : 32);
      default: throw new NodeError(`un tipo que no se esperaba: ${type}`);
    }
  }
  return value();
}

/** Si el nodo está lleno, se le pregunta dos veces más: la persona está esperando con el celular en la mano. */
const BUSY_WAITS_MS: readonly number[] = [500, 1500];

async function ask(method: string, params: object, fetchImpl: typeof fetch, waits: readonly number[] = BUSY_WAITS_MS): Promise<Record<string, unknown>> {
  try {
    const response = await fetchImpl(NODE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: timeLimit(NODE_MAX_MS),
    });
    const body = (await response.json().catch(() => null)) as { result?: Record<string, unknown> } | null;
    const [wait, ...rest] = waits;
    if (wait !== undefined && (isBusyStatus(response.status) || isBusyAnswer(body))) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      return await ask(method, params, fetchImpl, rest);
    }
    const result = body?.result;
    if (response.ok && result && typeof result.latestLedger === "number") return result;
  } catch {
    /* sin conexión, tardó demasiado o no es una respuesta del nodo */
  }
  throw new NodeError("el nodo no contestó");
}

async function read(contractId: string, fn: string, args: number[][], fetchImpl: typeof fetch): Promise<{ value: unknown; ledger: number }> {
  const result = await ask("simulateTransaction", { transaction: toBase64(readCall(contractId, fn, args)) }, fetchImpl);
  const xdr = (result.results as Array<{ xdr?: unknown }> | undefined)?.[0]?.xdr;
  if (typeof xdr !== "string") throw new NodeError("el contrato no contestó");
  return { value: readValue(xdr), ledger: result.latestLedger as number };
}

export async function chainBallot(contractId: string, fetchImpl: typeof fetch = fetch): Promise<ChainBallot> {
  const { value, ledger } = await read(contractId, "info", [], fetchImpl);
  const { poll_id: pollId, root, enrolled, min_enrolled: minEnrolled, closed } = (value ?? {}) as Record<string, unknown>;
  if (typeof pollId !== "string" || typeof root !== "string" || typeof enrolled !== "number" || typeof minEnrolled !== "number" || typeof closed !== "boolean") {
    throw new NodeError("no es una votación");
  }
  return { pollId, root, enrolled, minEnrolled, closed, ledger };
}

/** Los primeros `count` compromisos de la lista, en orden. Pueden venir menos si el nodo que contesta va un poco atrás. */
export async function chainLeaves(contractId: string, count: number, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const starts = Array.from({ length: Math.ceil(count / LEAVES_PAGE) }, (_, i) => i * LEAVES_PAGE);
  const pages = await Promise.all(starts.map((from) => read(contractId, "leaves", [u32(from), u32(Math.min(LEAVES_PAGE, count - from))], fetchImpl)));
  return pages.flatMap(({ value }) => value as string[]);
}

/**
 * Si el contrato ya contó un voto con ese número. Se busca la marca que deja y no se simula el voto: así se encuentra
 * también cuando la votación cerró justo después de contarlo.
 */
export async function chainHasVote(contractId: string, nullifierHash: string, fetchImpl: typeof fetch = fetch): Promise<{ counted: boolean; ledger: number }> {
  const result = await ask("getLedgerEntries", { keys: [toBase64(usedKey(contractId, nullifierHash))] }, fetchImpl);
  return { counted: Array.isArray(result.entries) && result.entries.length > 0, ledger: result.latestLedger as number };
}
