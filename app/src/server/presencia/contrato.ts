// In English: the calls to rumbo-gate and rumbo-pool, with the same helpers as rumbo-pass. The server's door account
// signs what lets people in; the sponsor's account signs its station, its scanners and its deposit.
//
// Los contratos de la puerta de dos firmas y del pozo (contracts/rumbo-gate y contracts/rumbo-pool), con los mismos
// helpers que rumbo-pass (src/server/stellar.ts). Crear el contrato de pozos va por la patrocinadora; lo demás, por las
// cuentas que se turnan (canales.ts). Quién firma cada cosa:
//
//   la cuenta de la puerta   create_gate, add_pass, admit y redeem. Es el `operator` de los dos contratos.
//   quien auspicia           open_station, set_key y open. Con la cuenta de prueba, acá; con su celular, en celular/red.ts.
//   nadie                    record_many, que lleva adentro las firmas de los celulares, y settle.
import { randomBytes } from "node:crypto";
import { Address, type Keypair, Operation, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import type { SignedReading } from "../../lib/presencia-lectura.ts";
import { stationCodesExpireAt } from "../../lib/station-code.ts";
import { serialized } from "../compartido.ts";
import { GATE_WASM, POOL_WASM, type poolNetwork } from "../pozo.ts";
import {
  ContractError,
  INCLUSION_FEE,
  NETWORK_PASSPHRASE,
  TX_TIMEOUT_SECONDS,
  getGate,
  getRpc,
  getSponsor,
  getTestAsset,
  invoke,
  keypairSigner,
  readContract,
  fundWithFriendbot,
  submitSponsored,
  walletChain,
  withSponsorLock,
  type AuthSigner,
  type SubmitHooks,
  type TxResult,
} from "../stellar.ts";
import type { phoneChain } from "./celular/red.ts";
import { findPoolContract, savePoolContract } from "./tablas.ts";

/** Lo que contesta la puerta por cada lectura. Los demás números son que no cuenta (contracts/rumbo-gate/README.md). */
export const COUNTED = 0;
export const ALREADY_SEEN = 101;
/** El pozo ya pagó todo lo ganado hasta ahora. */
const NOTHING_TO_RELEASE = 204;
/**
 * Cuánto después de retirar un celular se aceptan las lecturas que hizo antes, en segundos. Corto a propósito: mientras dura, quien lo tiene
 * puede decir que leyó a alguien antes de que lo retiraran, y el contrato no lo puede saber.
 */
const GRACE_SECONDS = 600;
/** El tope del contrato (MAX_OPEN_SECONDS): más lejos que esto, la puerta no se crea. */
const MAX_OPEN_SECONDS = 366 * 86_400;
/** Las lecturas que entran juntas en una transacción: lo mide una prueba del contrato. */
export const READINGS_PER_TX = 10;

const address = (value: string) => new Address(value).toScVal();
const u32 = (value: number) => nativeToScVal(value, { type: "u32" });
const u64 = (value: number) => nativeToScVal(value, { type: "u64" });
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });
const bytes = (value: string) => xdr.ScVal.scvBytes(Buffer.from(value, "base64url"));
/** Un struct del contrato es un mapa con las claves en orden. */
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.keys(fields).sort().map((key) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val: fields[key]! })));

export interface GateTerms {
  /** La cuenta de quien organiza: administra la puerta y cobra el pozo. */
  organizer: string;
  /** La llave pública del evento, con la que se certifican los celulares. */
  issuer: Uint8Array;
  /** Cuándo deja de contar, en segundos. */
  closesAt: number;
}

export interface PoolTerms {
  gate: string;
  station: number;
  /** Los montos, en la unidad mínima del activo. */
  perPerson: bigint;
  maxPeople: number;
  advance: bigint;
}

/** Los argumentos de cada función, en su orden. Una prueba los compara con la interfaz de cada WASM. */
export const presenceArgs = {
  openStation: (admin: string) => [address(admin)],
  createGate: (salt: Uint8Array, t: GateTerms) => [xdr.ScVal.scvBytes(salt), address(t.organizer), xdr.ScVal.scvBytes(t.issuer), u64(t.closesAt), u64(GRACE_SECONDS)],
  setKey: (station: number, key: string, from: number, until: number) => [u32(station), bytes(key), u64(from), u64(until)],
  recordMany: (reads: readonly SignedReading[]) => [
    xdr.ScVal.scvVec(
      reads.map((r) =>
        struct({
          pass: address(r.pass),
          attendee: address(r.attendee),
          phone: bytes(r.phone),
          cert_sig: bytes(r.certSig),
          window: u32(r.window),
          phone_sig: bytes(r.phoneSig),
          station: u32(r.station),
          scanner: bytes(r.scanner),
          at: u64(r.at),
          scanner_sig: bytes(r.scannerSig),
        }),
      ),
    ),
  ],
  admit: (pass: string, attendee: string) => [xdr.ScVal.scvVec([struct({ pass: address(pass), attendee: address(attendee) })])],
  open: (sponsor: string, t: PoolTerms) => [address(sponsor), address(t.gate), u32(t.station), i128(t.perPerson), u32(t.maxPeople), i128(t.advance)],
};

const door = (): AuthSigner[] => [keypairSigner(getGate())];

/**
 * Cuándo deja de contar la puerta de un evento, en segundos: cuando vencen los códigos de sus puestos. Null si no puede
 * tener puerta: sin una fecha que se lea, ya pasado, o a más de un año.
 */
export function gateClosesAt(event: { startsAt: string; endsAt: string | null }, now: number = Date.now()): number | null {
  const at = Math.floor(stationCodesExpireAt(event) / 1000);
  const left = at - now / 1000;
  return left > TX_TIMEOUT_SECONDS && left < MAX_OPEN_SECONDS ? at : null;
}

/** Las funciones de la puerta. Es un objeto para que las pruebas sin red lo reemplacen, como rumboPass. */
export const rumboGate = {
  /** Suma un contrato de credenciales del evento. No se puede sacar. */
  addPass(gate: string, pass: string): Promise<TxResult> {
    return invoke(gate, "add_pass", [address(pass)], door());
  },
  /** Abre un puesto que administra esa cuenta, sin pedirle permiso a nadie. */
  async openStation(gate: string, admin: AuthSigner): Promise<TxResult & { station: number }> {
    const result = await invoke(gate, "open_station", presenceArgs.openStation(admin.address), [admin]);
    return { ...result, station: Number(result.returnValue) };
  },
  /** Da de alta la llave de un celular en un puesto, o le cambia las horas, en segundos. Firma quien administra el puesto. */
  setKey(gate: string, k: { station: number; key: string; from: number; until: number }, admin: AuthSigner): Promise<TxResult> {
    return invoke(gate, "set_key", presenceArgs.setKey(k.station, k.key, k.from, k.until), [admin]);
  },
  /**
   * Manda hasta READINGS_PER_TX lecturas y devuelve un código por cada una. Primero pregunta sin mandar nada: las que no
   * van a contar no gastan una transacción. Con una firma falsa falla la tanda entera, sin decir cuál es.
   */
  async recordMany(gate: string, reads: readonly SignedReading[]): Promise<{ codes: number[]; hash: string | null }> {
    const codes = ((await readContract(gate, "record_many", presenceArgs.recordMany(reads))) as unknown[]).map(Number);
    const good = reads.filter((_, i) => codes[i] === COUNTED);
    if (good.length === 0) return { codes, hash: null };
    const result = await invoke(gate, "record_many", presenceArgs.recordMany(good));
    const final = (result.returnValue as unknown[]).map(Number);
    return { codes: codes.map((code) => (code === COUNTED ? final.shift()! : code)), hash: result.hash };
  },
  /** La entrada con la firma del servidor sola, como check_in de rumbo-pass y con sus mismos errores. No suma en ningún puesto. */
  async admit(gate: string, pass: string, attendee: string, hooks: SubmitHooks = {}): Promise<TxResult> {
    const args = presenceArgs.admit(pass, attendee);
    const check = (codes: unknown) => {
      const code = Number((codes as unknown[])[0]);
      if (code !== 0) throw new ContractError(`La puerta no la dejó entrar: Error(Contract, #${code})`, code);
    };
    // El "no" viene en la respuesta y la transacción igual sale bien: se pregunta antes, para que en el espejo no quede
    // como suya una transacción que no hizo nada.
    check(await readContract(gate, "admit", args));
    const result = await invoke(gate, "admit", args, door(), hooks);
    check(result.returnValue);
    return result;
  },
  /** El canje de siempre, por la puerta. */
  redeem(gate: string, pass: string, attendee: string, benefit: number, hooks: SubmitHooks = {}): Promise<TxResult> {
    return invoke(gate, "redeem", [address(pass), address(attendee), u32(benefit)], door(), hooks);
  },
  /** Quién administra un puesto y cuánta gente contó. */
  async station(gate: string, id: number): Promise<{ admin: string; count: number }> {
    const value = (await readContract(gate, "station", [u32(id)])) as { admin: unknown; count: unknown };
    return { admin: String(value.admin), count: Number(value.count) };
  },
  /** A qué hora contó esa cuenta en ese puesto, en segundos, o null. */
  async presence(gate: string, station: number, attendee: string): Promise<number | null> {
    const at = await readContract(gate, "presence", [u32(station), address(attendee)]);
    return at === null || at === undefined ? null : Number(at);
  },
};

/** Las del contrato de pozos. Un pozo se lee con readPool (src/server/pozo.ts), que además mira que el contrato sea bueno. */
export const rumboPool = {
  /** Crea el contrato de pozos, que cobra en el USDC de este servidor y obedece a su cuenta de puerta. */
  async deploy(asset: string): Promise<string> {
    return withSponsorLock(async () => {
      const creator = getSponsor().publicKey();
      const tx = new TransactionBuilder(await getRpc().getAccount(creator), { fee: INCLUSION_FEE, networkPassphrase: NETWORK_PASSPHRASE })
        .addOperation(
          Operation.createCustomContract({
            address: new Address(creator),
            wasmHash: Buffer.from(POOL_WASM, "hex"),
            constructorArgs: [address(asset), xdr.ScVal.scvBytes(Buffer.from(GATE_WASM, "hex")), address(getGate().publicKey())],
            salt: randomBytes(32),
          }),
        )
        .setTimeout(TX_TIMEOUT_SECONDS)
        .build();
      const { returnValue } = await submitSponsored(tx);
      if (typeof returnValue !== "string") throw new Error("La red no devolvió el id del contrato de pozos.");
      return returnValue;
    });
  },
  /** Crea la puerta de un evento. La crea el contrato de pozos, y por eso después la acepta: sabe que nació vacía. */
  async createGate(pool: string, terms: GateTerms): Promise<TxResult & { contractId: string }> {
    const result = await invoke(pool, "create_gate", presenceArgs.createGate(randomBytes(32), terms), door());
    return { ...result, contractId: String(result.returnValue) };
  },
  /** Que la cuenta de prueba de quien auspicia exista y tenga ese USDC, comprado con el XLM que le da friendbot. */
  async fund(sponsor: Keypair, amount: number): Promise<void> {
    await fundWithFriendbot(sponsor.publicKey());
    await walletChain.topUpTestUsdc(sponsor.publicKey(), amount, sponsor);
  },
  /** Deposita todo y le paga el anticipo a quien organiza. Devuelve el número del pozo. */
  async open(pool: string, terms: PoolTerms, sponsor: AuthSigner, hooks: SubmitHooks = {}): Promise<TxResult & { id: number }> {
    const result = await invoke(pool, "open", presenceArgs.open(sponsor.address, terms), [sponsor], hooks);
    return { ...result, id: Number(result.returnValue) };
  },
  /** El número del pozo que abrió esa transacción, para el pedido que se cortó antes de saberlo; si no, que falló o que la red no la conoce. */
  async openedBy(hash: string): Promise<number | "failed" | "missing"> {
    const tx = await getRpc().getTransaction(hash);
    if (tx.status === rpc.Api.GetTransactionStatus.SUCCESS) return Number(scValToNative(tx.returnValue!));
    return tx.status === rpc.Api.GetTransactionStatus.FAILED ? "failed" : "missing";
  },
  /** Paga lo que falte por la gente contada. Null si no había nada que pagar. */
  async settle(pool: string, id: number): Promise<(TxResult & { paid: bigint }) | null> {
    try {
      const result = await invoke(pool, "settle", [u32(id)]);
      return { ...result, paid: BigInt(result.returnValue as bigint) };
    } catch (error) {
      if (error instanceof ContractError && error.rawCode === NOTHING_TO_RELEASE) return null;
      throw error;
    }
  },
};

declare global {
  /**
   * Una red de mentira para las capturas y las pruebas con un servidor adentro, como __rumboVoteChain. En producción se ignora.
   * `phone` es lo que firma quien auspicia en su celular (celular/red.ts), y `read`, lo que lee la página del pozo (server/pozo.ts).
   */
  var __rumboPresenceChain: { gate: typeof rumboGate; pool: typeof rumboPool; phone?: typeof phoneChain; read?: typeof poolNetwork } | undefined;
}

const real = { gate: rumboGate, pool: rumboPool };

export function presenceChain(): typeof real {
  return process.env.NODE_ENV === "production" ? real : (globalThis.__rumboPresenceChain ?? real);
}

/** El contrato de pozos de este servidor. Lo crea la primera vez que hace falta. */
export async function ensurePoolContract(): Promise<string> {
  const terms = { operator: getGate().publicKey(), asset: getTestAsset().contract, poolWasm: POOL_WASM, gateWasm: GATE_WASM };
  const known = await findPoolContract(terms);
  if (known) return known;
  return serialized("pool-contract", async () => {
    const found = await findPoolContract(terms);
    if (found) return found;
    const contractId = await presenceChain().pool.deploy(terms.asset);
    await savePoolContract(terms, contractId);
    return (await findPoolContract(terms)) ?? contractId;
  });
}
