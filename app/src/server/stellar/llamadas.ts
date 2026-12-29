// Llamar a un contrato, sea el de un evento, una votación, una puerta o un pozo: simular, firmar lo que pide cada
// cuenta y mandar con algo de margen (invoke). Leer no manda nada (readContract). Si quien firma es la persona en su
// dispositivo son dos pasos: prepareExternalAuth y, con la firma de vuelta, invokePresigned.
import {
  Account,
  BASE_FEE,
  Contract,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  inspectAuthEntry,
  rpc,
  scValToNative,
  type Keypair,
  type SorobanDataBuilder,
  type Transaction,
  type xdr,
} from "@stellar/stellar-sdk";
import { getEnv } from "../env.ts";
import { requireContractId } from "./despliegue.ts";
import { TX_TIMEOUT_SECONDS, sendAndWait, sleepMs, type SubmitHooks, type TxResult } from "./envio.ts";
import { ContractError, OutdatedSimulation, errorFromSimulation } from "./errores.ts";
import { INCLUSION_FEE, NETWORK_PASSPHRASE, getRpc, getSponsor, isBehind } from "./red.ts";
import { withSource } from "./turnos.ts";

/** Los nombres de las funciones del contrato, en un solo lugar. */
export const CONTRACT_FN = {
  register: "register",
  buy: "buy",
  checkIn: "check_in",
  redeem: "redeem",
  extendTtl: "extend_ttl",
  status: "status",
  attendees: "attendees",
  info: "info",
} as const;
/** Las funciones del contrato de una votación (contracts/rumbo-vote). Las usa src/server/voto/contrato.ts. */
export type VoteFn = "enroll" | "vote" | "close" | "info" | "enrollment" | "leaves";
/** Las de la puerta de dos firmas y las del pozo (contracts/rumbo-gate y rumbo-pool). Las usa src/server/presencia/contrato.ts. */
export type GateFn = "add_pass" | "open_station" | "set_key" | "record_many" | "admit" | "redeem" | "station" | "presence";
export type PoolFn = "create_gate" | "open" | "settle" | "cancel" | "close";
/** Las de las insignias (contracts/rumbo-badge). Las usa src/server/insignia/contrato.ts. */
export type BadgeFn = "claim" | "transfer" | "burn" | "badge";
export type ContractFn = (typeof CONTRACT_FN)[keyof typeof CONTRACT_FN] | VoteFn | GateFn | PoolFn | BadgeFn;

/** Quien firma, por una cuenta, las autorizaciones que pide el contrato. */
export interface AuthSigner {
  readonly address: string;
  /** La semilla de 32 bytes de la cuenta (solo las cuentas de prueba que guarda el servidor): en Solana firma la compra. */
  readonly secretSeed?: Uint8Array;
  signAuthEntry(entry: xdr.SorobanAuthorizationEntry, validUntilLedger: number): Promise<xdr.SorobanAuthorizationEntry>;
}

export function keypairSigner(keypair: Keypair): AuthSigner {
  return {
    address: keypair.publicKey(),
    secretSeed: keypair.rawSecretKey(),
    signAuthEntry: (entry, validUntilLedger) => authorizeEntry(entry, keypair, validUntilLedger, NETWORK_PASSPHRASE),
  };
}

/**
 * Cuántos ledgers vale una autorización que firma el servidor: unos cien segundos, poco más que la transacción que la
 * lleva. Quien la tenga puede mandarla en otra transacción mientras valga, y con menos ledgers cuesta menos:
 * https://developers.stellar.org/docs/build/guides/transactions/signing-soroban-invocations
 */
const AUTH_VALID_LEDGERS = 20;

/**
 * Declara algo más de lo que gastó la simulación. Entre simular y entrar, otras transacciones pueden agrandar lo que esta
 * escribe (check_in reescribe la lista de quienes entraron, unos 44 bytes por persona), y lo que se pasa de lo declarado
 * la red lo corta. Con más recursos sube la comisión mínima, así que sube también la comisión:
 * https://developers.stellar.org/docs/learn/fundamentals/contract-development/contract-interactions/transaction-simulation#resources
 */
function leaveRoom(data: SorobanDataBuilder): bigint {
  const { resources, resourceFee } = data.build();
  const fee = (resourceFee * 5n) / 4n + 50_000n;
  data.setResources(Math.ceil(Number(resources.instructions) * 1.25), Number(resources.diskReadBytes), Number(resources.writeBytes) + 2048).setResourceFee(fee);
  return fee;
}

/** Cuántas veces se le pregunta a un nodo atrasado, y cada cuánto: un ledger tarda cinco segundos. */
const LAG_TRIES = 10;
const LAG_MS = 1_000;

/**
 * Simula. Un "no" de un nodo que todavía no vio lo último que este servidor confirmó no cuenta: alguien recién inscripto figuraba sin
 * credencial, y una entrada recién marcada, sin marcar. Se espera a que se ponga al día.
 */
async function simulate(tx: Transaction, auth?: "enforce"): Promise<rpc.Api.SimulateTransactionResponse> {
  for (let attempt = 1; ; attempt++) {
    const sim = await getRpc().simulateTransaction(tx, undefined, auth);
    if (!rpc.Api.isSimulationError(sim) || !isBehind(sim.latestLedger) || attempt === LAG_TRIES) return sim;
    await sleepMs(LAG_MS);
  }
}

/**
 * Simula, firma las autorizaciones de cada cuenta con su firmante, arma la transacción con la
 * comisión de la simulación, la firma con `source`, la manda y espera el resultado. La transacción tiene que tener a
 * `source` como fuente (la patrocinadora, si no se dice) y una sola operación de contrato. Quien la construyó ya
 * consumió un número de secuencia: construir y mandar van dentro de withSource, o de withSponsorLock.
 *
 * Con `presigned`, las autorizaciones ya vienen firmadas desde otro dispositivo (la cuenta propia de la
 * persona, con Pollar): van en la operación desde la simulación, que entonces las verifica (enforce), y
 * nadie más firma nada salvo la fuente el sobre.
 */
export async function submitSponsored(
  tx: Transaction,
  signers: AuthSigner[] = [],
  hooks: SubmitHooks = {},
  presigned: xdr.SorobanAuthorizationEntry[] = [],
  source: Keypair = getSponsor(),
  fn?: ContractFn,
): Promise<TxResult> {
  const server = getRpc();
  const op = tx.operations[0];
  if (!op || op.type !== "invokeHostFunction" || tx.operations.length !== 1) {
    throw new Error("submitSponsored espera una transacción con una sola operación de contrato");
  }
  if (presigned.length > 0) {
    // El mismo número de secuencia: cloneFrom lo copia.
    tx = TransactionBuilder.cloneFrom(tx).clearOperations().addOperation(Operation.invokeHostFunction({ source: op.source, func: op.func, auth: presigned })).build();
  }

  const sim = await simulate(tx, presigned.length > 0 ? "enforce" : undefined);
  if (rpc.Api.isSimulationError(sim)) throw errorFromSimulation(sim);
  if (rpc.Api.isSimulationRestore(sim)) {
    throw new ContractError("El contrato tiene estado archivado: hay que restaurarlo (restoreFootprint) antes de usarlo.", null);
  }

  const validUntil = sim.latestLedger + AUTH_VALID_LEDGERS;
  const auth =
    presigned.length > 0
      ? presigned
      : await Promise.all(
          (sim.result?.auth ?? []).map(async (entry) => {
            const address = inspectAuthEntry(entry).address;
            if (!address) return entry; // la cuenta fuente: la firma del sobre alcanza
            const signer = signers.find((s) => s.address === address);
            if (!signer) throw new Error(`Falta quien firme la autorización de ${address}`);
            return signer.signAuthEntry(entry, validUntil);
          }),
        );

  sim.minResourceFee = String(leaveRoom(sim.transactionData));

  const built = rpc
    .assembleTransaction(tx, sim)
    .clearOperations()
    .addOperation(Operation.invokeHostFunction({ source: op.source, func: op.func, auth }))
    .build();
  built.sign(source);
  await hooks.onSubmitted?.(Buffer.from(built.hash()).toString("hex"));

  // Para borrar hay que volver a comprobar la custodia en cada intento. Ante un corte,
  // se consulta el hash pero no se reenvía el sobre firmado.
  return sendAndWait(server, built, hooks, fn === "burn" ? { delaysMs: [] } : undefined);
}

/** Construye una transacción de contrato con esa cuenta como fuente. Consume un número de secuencia. */
export async function buildInvoke(contractId: string, fn: ContractFn, args: xdr.ScVal[], source: Keypair = getSponsor()): Promise<Transaction> {
  const account = await getRpc().getAccount(source.publicKey());
  return new TransactionBuilder(account, { fee: INCLUSION_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(new Contract(requireContractId(contractId)).call(fn, ...args))
    .setTimeout(TX_TIMEOUT_SECONDS)
    .build();
}

/**
 * Construye, firma y manda una operación del contrato, a la vez que otras (withSource). La cuenta fuente cambia: toda
 * cuenta a la que el contrato le pida autorización tiene que venir en `signers`, también las del servidor. Si lo que se
 * simuló quedó viejo, prueba una vez más.
 */
export function invoke(contractId: string, fn: ContractFn, args: xdr.ScVal[], signers: AuthSigner[] = [], hooks: SubmitHooks = {}, presigned: xdr.SorobanAuthorizationEntry[] = []): Promise<TxResult> {
  return withSource(async (source) => {
    const attempt = async () => submitSponsored(await buildInvoke(contractId, fn, args, source), signers, hooks, presigned, source, fn);
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof OutdatedSimulation)) throw error;
      return attempt();
    }
  });
}

/**
 * Cuánto vale la firma que da otro dispositivo (la cuenta propia, con Pollar): unos cinco minutos. Pollar
 * rechaza las autorizaciones que vencen demasiado lejos, y la persona firma enseguida.
 */
export const EXTERNAL_AUTH_VALID_LEDGERS = 60;

/** Lo que una cuenta propia tiene que firmar en su dispositivo: la autorización sin firmar y hasta qué ledger vale. */
export interface PreparedAuth {
  /** La autorización (SorobanAuthorizationEntry) en XDR base64, sin firmar. */
  entryXdr: string;
  validUntilLedger: number;
  latestLedger: number;
}

/**
 * Simula la operación para saber qué le va a pedir el contrato a `address`, sin firmar ni mandar nada (no
 * gasta ningún número de secuencia: va fuera de todo turno). Pide las credenciales de antes de
 * CAP-71 (useUpgradedAuth false), las que entiende cualquier billetera; la red acepta las dos. La operación
 * tiene que pedirle autorización a esa cuenta y a ninguna otra.
 */
export async function prepareExternalAuth(contractId: string, fn: ContractFn, args: xdr.ScVal[], address: string): Promise<PreparedAuth> {
  const tx = await buildInvoke(contractId, fn, args);
  const sim = await getRpc().simulateTransaction(tx, undefined, "record", false);
  if (rpc.Api.isSimulationError(sim)) throw errorFromSimulation(sim);
  if (rpc.Api.isSimulationRestore(sim)) {
    throw new ContractError("El contrato tiene estado archivado: hay que restaurarlo (restoreFootprint) antes de usarlo.", null);
  }
  const withAddress = (sim.result?.auth ?? []).filter((entry) => inspectAuthEntry(entry).address !== null);
  if (withAddress.length !== 1 || inspectAuthEntry(withAddress[0]!).address !== address) {
    throw new Error(`${fn} pide ${withAddress.length} autorizaciones de cuenta; se esperaba una sola, de ${address}`);
  }
  return { entryXdr: withAddress[0]!.toXdr("base64"), validUntilLedger: sim.latestLedger + EXTERNAL_AUTH_VALID_LEDGERS, latestLedger: sim.latestLedger };
}

/** Manda una operación del contrato con autorizaciones ya firmadas por otro dispositivo. */
export function invokePresigned(contractId: string, fn: ContractFn, args: xdr.ScVal[], presigned: xdr.SorobanAuthorizationEntry[], hooks: SubmitHooks = {}): Promise<TxResult> {
  return invoke(contractId, fn, args, [], hooks, presigned);
}

/** Lee del contrato sin mandar nada: simula y devuelve el valor convertido. */
export async function readContract(contractId: string, fn: ContractFn, args: xdr.ScVal[] = []): Promise<unknown> {
  const source = getEnv("STELLAR_SPONSOR_SECRET") ? getSponsor().publicKey() : "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
  const tx = new TransactionBuilder(new Account(source, "0"), { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(new Contract(requireContractId(contractId)).call(fn, ...args))
    .setTimeout(60)
    .build();
  const sim = await getRpc().simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw errorFromSimulation(sim);
  return sim.result?.retval ? scValToNative(sim.result.retval) : undefined;
}
