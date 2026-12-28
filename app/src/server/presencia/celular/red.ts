// In English: what goes to the network with a signature made on the sponsor's phone. The server only builds the transaction, pays its
// fee and waits.
//
// Lo que va a la red con la firma que hizo el celular de quien auspicia: crear su cuenta, que reciba el USDC, abrir su puesto,
// autorizar un celular y depositar. El servidor arma la transacción, la paga y la espera: la llave no la tiene.
//
// Va aparte de invoke (server/stellar.ts) por una razón: abrir un puesto y abrir un pozo toman el número que sigue, y con mucha gente
// a la vez el que se simuló ya es de otra persona. Acá se declaran también los números que vienen (roomForOthers): si no, por cada
// cierre de la red entraría una sola.
import {
  Keypair,
  Operation,
  Transaction,
  TransactionBuilder,
  inspectAuthEntry,
  rpc,
  scValToNative,
  xdr,
  type SorobanDataBuilder,
} from "@stellar/stellar-sdk";
import type { SignedReading } from "../../../lib/presencia-lectura.ts";
import { MAX_CHANNELS } from "../../canales.ts";
import {
  ContractError,
  INCLUSION_FEE,
  NETWORK_PASSPHRASE,
  OutdatedSimulation,
  SubmissionRejected,
  TX_TIMEOUT_SECONDS,
  buyUsdc,
  createAccounts,
  getRpc,
  getSponsor,
  getTestAsset,
  invoke,
  keypairSigner,
  rumboPass,
  sendAndWait,
  submitClassic,
  withSource,
  type SubmitHooks,
  type TxResult,
  type TxSender,
} from "../../stellar.ts";
import { presenceArgs, type PoolTerms } from "../contrato.ts";
import type { KeyTerm } from "../../../lib/sponsor/types.ts";

/** Cómo está una cuenta en la red. */
export interface Wallet {
  exists: boolean;
  /** El número con el que sale su próxima transacción. */
  sequence: bigint;
  /** Su USDC, en la unidad mínima. Null: todavía no lo acepta. */
  usdc: bigint | null;
}

/** Cómo terminó una transacción, para el paso que se cortó antes de saberlo. */
export type Outcome = { status: "success"; value: unknown } | { status: "failed" | "missing" };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Quien espera está mirando la pantalla: se pregunta dos veces por segundo, y no una. */
const sender: TxSender = {
  sendTransaction: (tx) => getRpc().sendTransaction(tx),
  pollTransaction: (hash, { attempts = 1 } = {}) => getRpc().pollTransaction(hash, { attempts: attempts * 2, sleepStrategy: () => 500 }),
};

/** Un ledger tarda cinco segundos: lo que se espera a que el nodo que contesta vea lo que otro ya confirmó. */
const LAG_TRIES = 5;
const LAG_MS = 1_200;

/** Corre `ask` de nuevo mientras `isBehind` diga que falló por preguntarle a un nodo atrasado. */
async function despiteLag<T>(ask: () => Promise<T>, isBehind: (error: unknown) => boolean): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ask();
    } catch (error) {
      if (attempt === LAG_TRIES || !isBehind(error)) throw error;
    }
    await sleep(LAG_MS);
  }
}

/**
 * Lo que el contrato numera, y cuánto pesa cada anotación, en bytes. Las que ya existen al entrar la red las cuenta como escritas aunque
 * nadie las toque: medido con veinticuatro puestos a la vez, sin este lugar una de cada cuatro transacciones se cortaba.
 */
const NUMBERED = { Station: 160, Pool: 700 };
type Numbered = keyof typeof NUMBERED;

/** Declara también los `MAX_CHANNELS` números que siguen al que tocó: son los que otras personas pueden tomar antes. */
function roomForOthers(data: SorobanDataBuilder, counted: Numbered): void {
  for (const key of data.getReadWrite()) {
    if (key.type !== "contractData") continue;
    const { contract, key: name, durability } = key.value;
    const [label, taken] = (name.type === "scvVec" ? scValToNative(name) : []) as unknown[];
    if (label !== counted) continue;
    const next = Array.from({ length: MAX_CHANNELS }, (_, i) =>
      xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract, key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(counted), xdr.ScVal.scvU32(Number(taken) + 1 + i)]), durability })),
    );
    data.appendFootprint([], next);
    return;
  }
}

/** Mirar los números declarados de más también cuesta trabajo, y con lo que gastó la simulación la red corta la transacción. */
const ROOM_INSTRUCTIONS = 5_000_000;
/** Con qué se paga todo eso: centésimas de XLM de prueba. */
const ROOM_FEE = 200_000n;

function leaveRoom(data: SorobanDataBuilder, counted: Numbered | null): void {
  if (counted) roomForOthers(data, counted);
  const { resources, resourceFee } = data.build();
  const writes = Number(resources.writeBytes) + 2048 + (counted ? MAX_CHANNELS * NUMBERED[counted] : 0);
  data.setResources(Math.ceil(Number(resources.instructions) * 1.25) + ROOM_INSTRUCTIONS, Number(resources.diskReadBytes), writes).setResourceFee((resourceFee * 5n) / 4n + ROOM_FEE);
}

interface SignedCall {
  contract: string;
  fn: string;
  args: xdr.ScVal[];
  /** La autorización, con la firma del celular adentro. */
  entry: xdr.SorobanAuthorizationEntry;
  /** Lo que esta llamada numera, si toma el número que sigue. */
  counted?: Numbered;
}

/** Manda una llamada autorizada por un celular. La simulación ya comprueba su firma: una que no vale no gasta nada. */
function sendCall({ contract, fn, args, entry, counted }: SignedCall, hooks: SubmitHooks): Promise<TxResult> {
  const operation = Operation.invokeContractFunction({ contract, function: fn, args, auth: [entry] });
  const validUntil = inspectAuthEntry(entry).signatureExpirationLedger ?? 0;
  return withSource(async (source) => {
    const attempt = async () => {
      const server = getRpc();
      const tx = new TransactionBuilder(await server.getAccount(source.publicKey()), { fee: INCLUSION_FEE, networkPassphrase: NETWORK_PASSPHRASE }).addOperation(operation).setTimeout(TX_TIMEOUT_SECONDS).build();
      let seen = 0;
      // El rechazo puede ser de un nodo que todavía no vio la cuenta, el USDC o el puesto. Una firma vencida ya no va a valer.
      const simulation = await despiteLag(async () => {
        const answer = await server.simulateTransaction(tx, undefined, "enforce");
        seen = answer.latestLedger;
        if (!rpc.Api.isSimulationSuccess(answer) || rpc.Api.isSimulationRestore(answer)) throw refusal("error" in answer ? answer.error : "hay algo archivado que restaurar antes");
        return answer;
      }, () => seen < validUntil);
      leaveRoom(simulation.transactionData, counted ?? null);
      const built = rpc.assembleTransaction(tx, simulation).build();
      built.sign(source);
      await hooks.onSubmitted?.(Buffer.from(built.hash()).toString("hex"));
      return sendAndWait(sender, built, hooks);
    };
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof OutdatedSimulation)) throw error;
      return attempt();
    }
  });
}

function refusal(error: string): ContractError {
  const code = /Error\(Contract, #(\d+)\)/.exec(error);
  return new ContractError(`La red no acepta la operación: ${error}`, code ? Number(code[1]) : null);
}

/** La red todavía no conoce la cuenta que se acaba de crear. */
const isTooNew = (error: unknown): boolean => error instanceof SubmissionRejected && /txNoAccount/.test(error.message);

const u32 = (value: number) => xdr.ScVal.scvU32(value);

/** Es un objeto para que las pruebas y las capturas lo reemplacen, como el resto de presenceChain. */
export const phoneChain = {
  /** Esas cuentas, en un solo pedido y en ese orden. */
  async wallets(addresses: readonly string[]): Promise<Wallet[]> {
    const { asset } = getTestAsset();
    const keys = addresses.map((address) => {
      const accountId = Keypair.fromPublicKey(address).xdrPublicKey();
      return [xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })), xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({ accountId, asset: asset.toTrustLineXdrObject() }))] as const;
    });
    const { entries } = await getRpc().getLedgerEntries(...keys.flat());
    const found = new Map(entries.map(({ key, val }) => [key.toXdr("base64"), val]));
    return keys.map(([account, line]) => {
      const own = found.get(account.toXdr("base64"));
      const held = found.get(line.toXdr("base64"));
      return {
        exists: own !== undefined,
        sequence: own?.type === "account" ? own.value.seqNum + 1n : 0n,
        usdc: held?.type === "trustline" ? held.value.balance : null,
      };
    });
  },
  async latestLedger(): Promise<number> {
    return (await getRpc().getLatestLedger()).sequence;
  },
  /** Crea la cuenta que nació en el celular. Devuelve con qué número sale su primera transacción. */
  async createAccount(address: string): Promise<{ hash: string; sequence: bigint }> {
    const { hash, ledger } = await createAccounts([address]);
    // El número de una cuenta nueva es el del ledger en que se creó, corrido 32 bits: así no hay que volver a preguntar.
    return { hash, sequence: (BigInt(ledger) << 32n) + 1n };
  },
  /** Le deja ese USDC a la cuenta que lo reparte. Lo compra con el XLM de la patrocinadora, y la crea si es la primera vez. */
  async stockUp(payer: Keypair, amount: number): Promise<void> {
    const address = payer.publicKey();
    const [wallet] = await phoneChain.wallets([address]);
    if (!wallet!.exists) await createAccounts([address]);
    const purchase = await buyUsdc({ destination: address, amount, payer: getSponsor() });
    await submitClassic([Operation.changeTrust({ asset: getTestAsset().asset, source: address }), purchase.operation], [payer, purchase.signer]);
  },
  /** Deja listo el evento de práctica: quien organiza puede cobrar, y cada persona tiene su entrada. Lo que ya está no se repite. */
  async furnish(pass: string, organizer: Keypair, people: readonly Keypair[]): Promise<void> {
    const { asset } = getTestAsset();
    const addresses = [organizer, ...people].map((key) => key.publicKey());
    const wallets = await phoneChain.wallets(addresses);
    const missing = addresses.filter((_, i) => !wallets[i]!.exists);
    if (missing.length > 0) await createAccounts(missing);
    if (wallets[0]!.usdc === null) await submitClassic([Operation.changeTrust({ asset, source: organizer.publicKey() })], [organizer]);
    await Promise.all(
      people.map(async (key) => {
        const { has_pass } = await rumboPass.status(pass, key.publicKey());
        if (!has_pass) await despiteLag(() => rumboPass.register(pass, key.publicKey(), keypairSigner(key)), (error) => !(error instanceof ContractError && error.code !== null));
      }),
    );
  },
  /** La transacción con que la cuenta acepta y recibe el USDC, con su firma y la de quien lo paga. */
  sendMoney(transaction: string, from: { account: string; signature: Uint8Array; payer: Keypair }, hooks: SubmitHooks = {}): Promise<TxResult> {
    const tx = new Transaction(transaction, NETWORK_PASSPHRASE);
    tx.addSignature(from.account, Buffer.from(from.signature).toString("base64"));
    tx.sign(from.payer);
    return despiteLag(async () => {
      await hooks.onSubmitted?.(Buffer.from(tx.hash()).toString("hex"));
      return sendAndWait(sender, tx, hooks);
    }, isTooNew);
  },
  async openStation(gate: string, account: string, entry: xdr.SorobanAuthorizationEntry, hooks: SubmitHooks = {}): Promise<TxResult & { station: number }> {
    const result = await sendCall({ contract: gate, fn: "open_station", args: presenceArgs.openStation(account), entry, counted: "Station" }, hooks);
    return { ...result, station: Number(result.returnValue) };
  },
  setKey(gate: string, term: KeyTerm & { station: number }, entry: xdr.SorobanAuthorizationEntry, hooks: SubmitHooks = {}): Promise<TxResult> {
    return sendCall({ contract: gate, fn: "set_key", args: presenceArgs.setKey(term.station, term.key, term.from, term.until), entry }, hooks);
  },
  async deposit(pool: string, sponsor: string, terms: PoolTerms, entry: xdr.SorobanAuthorizationEntry, hooks: SubmitHooks = {}): Promise<TxResult & { id: number }> {
    const result = await sendCall({ contract: pool, fn: "open", args: presenceArgs.open(sponsor, terms), entry, counted: "Pool" }, hooks);
    return { ...result, id: Number(result.returnValue) };
  },
  /** Manda una lectura aunque no vaya a contar. La transacción sale bien, y el código del rechazo queda a la vista en su respuesta. */
  async recordAnyway(gate: string, reading: SignedReading, hooks: SubmitHooks = {}): Promise<{ code: number; hash: string }> {
    const { hash, returnValue } = await invoke(gate, "record_many", presenceArgs.recordMany([reading]), [], hooks);
    return { hash, code: Number((returnValue as unknown[])[0]) };
  },
  /** Termina el auspicio antes de la fecha: solo puede quien organiza. Devuelve lo que volvió a quien auspicia. */
  async cancel(pool: string, id: number, organizer: Keypair, hooks: SubmitHooks = {}): Promise<{ hash: string; refunded: bigint }> {
    const { hash, returnValue } = await invoke(pool, "cancel", [u32(id)], [keypairSigner(organizer)], hooks);
    return { hash, refunded: BigInt(returnValue as bigint) };
  },
  /** Lo mismo cuando la puerta ya dejó de contar: lo puede pedir cualquiera. */
  async close(pool: string, id: number, hooks: SubmitHooks = {}): Promise<{ hash: string; refunded: bigint }> {
    const { hash, returnValue } = await invoke(pool, "close", [u32(id)], [], hooks);
    return { hash, refunded: BigInt(returnValue as bigint) };
  },
  async outcome(hash: string): Promise<Outcome> {
    const tx = await getRpc().getTransaction(hash);
    if (tx.status === rpc.Api.GetTransactionStatus.SUCCESS) return { status: "success", value: tx.returnValue ? scValToNative(tx.returnValue) : null };
    return { status: tx.status === rpc.Api.GetTransactionStatus.FAILED ? "failed" : "missing" };
  },
};

/** La red de este proceso: la de prueba, o la de mentira que pusieron las pruebas y las capturas. */
export function phoneNetwork(): typeof phoneChain {
  return process.env.NODE_ENV === "production" ? phoneChain : (globalThis.__rumboPresenceChain?.phone ?? phoneChain);
}
