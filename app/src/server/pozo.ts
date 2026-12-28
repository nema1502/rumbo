// Un pozo de auspicio (contracts/rumbo-pool), leído de la red para la página pública /pozo/<contrato>/<id>. Solo lee: no
// manda nada, no guarda nada y no usa la base. Antes de creerle a un contrato se mira su código, porque cualquiera puede
// desplegar uno que conteste lo que quiera. Eso no alcanza: uno puede llenar su memoria y después cambiarse por el
// código bueno. Por eso se avisa cuando el pozo no es del contrato que publicó Rumbo. Los nombres de las personas no
// están en la red ni acá.
import { Account, BASE_FEE, Contract, StrKey, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { NETWORK_PASSPHRASE, getRpc } from "./stellar.ts";
import { solanaEnabled } from "./solana/index.ts";

/** El SHA-256 de contracts/wasm/rumbo_pool.wasm y rumbo_gate.wasm. Una prueba los compara con los archivos. */
export const POOL_WASM = "258df9bea403213fe28bb233589a9cc483a4be9d3f6157318c97c76760f8111d";
export const GATE_WASM = "8540edcd8c6a297d001cca7daf0ef344ad015411fc48cf587c076b2dcf31d58c";
/** El contrato de pozos que publicó Rumbo, el de contracts/deploy/presence.testnet.json. */
export const PUBLISHED_POOL = "CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B";
/** El pozo de ese contrato que quedó como muestra: a la gente y a los celulares los hizo un guion (pnpm presence). */
export const SCRIPTED_POOL_ID = "1";
/** El contrato del USDC que emite Circle en la red de prueba. */
export const CIRCLE_USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
/** El puesto de la puerta, que administra quien organiza. Los demás que acepta un pozo son de quien financia. */
const DOOR = 0;
const DECIMALS = 7;
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const UINT32_MAX = 4_294_967_295;

export interface PoolView {
  contract: string;
  /** Si es el contrato que publicó Rumbo. Otro con el mismo código pudo empezar con números inventados. */
  published: boolean;
  gate: string;
  asset: string;
  /** Si el activo es el USDC de Circle. Cualquiera puede emitir otro con el mismo nombre. */
  circle: boolean;
  sponsor: string;
  organizer: string;
  /** El puesto de la puerta que cuenta a la gente. */
  station: number;
  /** Quién lee a la gente: quien financia, en un puesto propio, o quien cobra, en su puerta. */
  countedBy: "sponsor" | "organizer";
  people: number;
  maxPeople: number;
  perPerson: number;
  deposited: number;
  advance: number;
  released: number;
  /** Lo ganado que todavía nadie mandó a pagar. */
  pending: number;
  /** Lo que volvió a quien financia o, si sigue abierto, lo que volvería si nadie más se suma. */
  refund: number;
  closed: boolean;
  /** Cuándo deja de contar la puerta, en ISO. */
  closesAt: string;
}

/** Lo que se le pregunta a la red. Es un objeto para que las pruebas sin red lo reemplacen, como rumboPass. */
export const poolNetwork = {
  /** El hash del código de un contrato. Null si no existe o si no es de código propio. */
  async wasmHash(contract: string): Promise<string | null> {
    const { entries } = await getRpc().getLedgerEntries(new Contract(contract).getFootprint());
    const data = entries[0]?.val;
    if (data?.type !== "contractData" || data.value.val.type !== "scvContractInstance") return null;
    const { executable } = data.value.val.value;
    return executable.type === "contractExecutableWasm" ? Buffer.from(executable.value.toBytes()).toString("hex") : null;
  },
  /** Lo que contesta una función. Null si el contrato la rechaza, por ejemplo porque ese pozo no existe. */
  async read(contract: string, method: string, args: xdr.ScVal[] = []): Promise<Record<string, unknown> | null> {
    const tx = new TransactionBuilder(new Account(NOBODY, "0"), { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
      .addOperation(new Contract(contract).call(method, ...args))
      .setTimeout(60)
      .build();
    const answer = await getRpc().simulateTransaction(tx);
    if (rpc.Api.isSimulationError(answer)) {
      if (answer.error.includes("Error(Contract, #")) return null;
      throw new Error(answer.error);
    }
    return answer.result ? (scValToNative(answer.result.retval) as Record<string, unknown>) : null;
  },
};

/** La de este proceso. En las pruebas y las capturas puede ser de mentira (presencia/contrato.ts, __rumboPresenceChain). */
const network = (): typeof poolNetwork => (process.env.NODE_ENV === "production" ? poolNetwork : (globalThis.__rumboPresenceChain?.read ?? poolNetwork));

const u32 = (value: number) => nativeToScVal(value, { type: "u32" });

/** Un pozo, o null si no existe, si el contrato no es el del pozo o en la edición de Solana. Lanza si la red no contesta. */
export async function readPool(contract: string, idText: string): Promise<PoolView | null> {
  const id = /^[1-9]\d{0,9}$/.test(idText) ? Number(idText) : 0;
  if (solanaEnabled() || !StrKey.isValidContract(contract) || id === 0 || id > UINT32_MAX) return null;
  const chain = network();
  if ((await chain.wasmHash(contract)) !== POOL_WASM) return null;
  const [config, pool] = await Promise.all([chain.read(contract, "config"), chain.read(contract, "pool", [u32(id)])]);
  if (!config || !pool) return null;
  // Con otro código de puerta, la cuenta de personas la podría inventar quien la desplegó.
  if (Buffer.from(config.gate_wasm as Uint8Array).toString("hex") !== GATE_WASM) return null;

  const gate = String(pool.gate);
  const station = Number(pool.station);
  const perPerson = BigInt(pool.per_person as bigint);
  const maxPeople = Number(pool.max_people);
  const advance = BigInt(pool.advance as bigint);
  const released = BigInt(pool.released as bigint);
  const closed = Boolean(pool.closed);
  // Abierto, el pozo se entera de la gente recién cuando alguien cobra: la cuenta de ahora la tiene la puerta.
  const counter = closed ? null : await chain.read(gate, "station", [u32(station)]);
  const people = counter ? Math.min(Number(counter.count), maxPeople) : Number(pool.people);
  const byPeople = perPerson * BigInt(people);
  const earned = byPeople > advance ? byPeople : advance;
  const deposited = perPerson * BigInt(maxPeople);
  const amount = (value: bigint) => Number(value) / 10 ** DECIMALS;
  const asset = String(config.asset);
  return {
    contract,
    published: contract === PUBLISHED_POOL,
    gate,
    asset,
    circle: asset === CIRCLE_USDC,
    sponsor: String(pool.sponsor),
    organizer: String(pool.organizer),
    station,
    countedBy: station === DOOR ? "organizer" : "sponsor",
    people,
    maxPeople,
    perPerson: amount(perPerson),
    deposited: amount(deposited),
    advance: amount(advance),
    released: amount(released),
    pending: amount(earned - released),
    refund: amount(closed ? BigInt(pool.refunded as bigint) : deposited - earned),
    closed,
    closesAt: new Date(Number(pool.closes_at) * 1000).toISOString(),
  };
}
