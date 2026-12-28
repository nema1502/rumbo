// In English: everything that talks to the Stellar testnet. The RPC and Horizon clients, the server's accounts that pay
// every fee, how a transaction is simulated, signed, sent and waited for, and the calls to rumbo-pass.
//
// Hablar con la red de prueba de Stellar: RPC y Horizon, las cuentas del servidor que pagan las
// comisiones de todo, y los helpers del contrato rumbo-pass (contracts/rumbo-pass). Nada de acá
// corre en el navegador.
//
// Cómo se paga una operación del contrato: la transacción la arma y la firma el servidor. La fuente, que
// paga la comisión, es un canal (canales.ts) o la patrocinadora. Lo que el contrato le pide a la persona
// (register, buy) o a la puerta (check_in, redeem) se firma como autorización aparte, con su cuenta. Así
// ninguna cuenta de persona necesita XLM.
//
// Cada evento tiene su propio contrato, con el precio fijo: por eso los helpers reciben el id del
// contrato (viene del tipo de entrada, o del evento). El despliegue de muestra deja dos, uno gratis
// y uno pago, en contracts/rumbo-pass/deploy/testnet.json.
import fs from "node:fs";
import path from "node:path";
import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  inspectAuthEntry,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
  type SorobanDataBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import { askWhileBusy } from "../lib/nodo-ocupado.ts";
import { ChannelPool, MOVED, channelCount } from "./canales.ts";
import { LeaseLost, serialized } from "./compartido.ts";
import { assertTestnet, friendbotUrl, getEnv, horizonUrl, repoRoot, requireEnv, rpcUrl } from "./env.ts";
import { getSolanaPass, isSolanaSignature, solanaEnabled } from "./solana/index.ts";

export const NETWORK_PASSPHRASE = Networks.TESTNET;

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
export type PoolFn = "create_gate" | "open" | "settle";
export type ContractFn = (typeof CONTRACT_FN)[keyof typeof CONTRACT_FN] | VoteFn | GateFn | PoolFn;

/** Los errores del contrato. Los códigos son parte de la interfaz y no se renumeran. */
export const CONTRACT_ERRORS = {
  1: "NoPass",
  2: "AlreadyHasPass",
  3: "SoldOut",
  4: "AlreadyCheckedIn",
  5: "NotCheckedIn",
  6: "AlreadyRedeemed",
  7: "NoSuchBenefit",
  8: "NotAuthorized",
  9: "NotFree",
  10: "NotPaid",
  11: "InvalidPrice",
  12: "InvalidFee",
  13: "InvalidCapacity",
  14: "InvalidBenefits",
  15: "NotConfigured",
} as const;
export type ContractErrorCode = keyof typeof CONTRACT_ERRORS;
export type ContractErrorName = (typeof CONTRACT_ERRORS)[ContractErrorCode];

/**
 * Los errores del contrato con los que no tiene sentido volver a intentar un registro del escáner: el pase
 * no existe en la cadena, el beneficio no está, la puerta no es la del evento o el contrato no se configuró.
 * Un registro del espejo con uno de estos errores quedó rechazado, no pendiente de sincronizar.
 */
export const PERMANENT_CONTRACT_ERRORS: ReadonlySet<string> = new Set<ContractErrorName>(["NoPass", "NoSuchBenefit", "NotAuthorized", "NotConfigured"]);

export function isPermanentContractError(error: string | null | undefined): boolean {
  return Boolean(error && PERMANENT_CONTRACT_ERRORS.has(error));
}

/** Lo que devuelve status(who). */
export interface PassStatusOnChain {
  has_pass: boolean;
  number: number;
  checked_in: boolean;
  /** Los beneficios canjeados, en el orden en que se canjearon. */
  redeemed: number[];
}

/** Lo que devuelve info(). El precio está en la unidad mínima del activo (siete decimales en USDC). */
export interface EventInfoOnChain {
  organizer: string;
  treasury: string;
  gate: string;
  asset: string;
  price: bigint;
  fee_bps: number;
  capacity: number;
  benefits: number;
  issued: number;
  checked_in: number;
}

/** USDC tiene siete decimales en Stellar: 10 USDC son 100000000. */
export const ASSET_DECIMALS = 7;
export function toStroops(amount: number | string): bigint {
  const [whole = "0", fraction = ""] = String(amount).split(".");
  return BigInt(whole) * 10n ** BigInt(ASSET_DECIMALS) + BigInt(fraction.padEnd(ASSET_DECIMALS, "0").slice(0, ASSET_DECIMALS));
}
export function fromStroops(stroops: bigint | number | string): number {
  return Number(BigInt(stroops)) / 10 ** ASSET_DECIMALS;
}

// ---------- Clientes y cuentas del servidor ----------

declare global {
  var __rumboRpc: rpc.Server | undefined;
  var __rumboHorizon: Horizon.Server | undefined;
  var __rumboSponsorQueue: Promise<unknown> | undefined;
  var __rumboChannels: { id: string; pool: ChannelPool } | undefined;
}

/** Lo más que se espera una respuesta del nodo. Sin esto, un pedido que no se contesta deja trabada a su cuenta. */
const RPC_TIMEOUT_MS = 20_000;

/**
 * El nodo de Stellar. Lo que se le pregunta pasa por httpClient.post: si contesta que está lleno, se le vuelve a preguntar.
 * Mandar una transacción no pasa por ahí: un 502 o un 504 puede ser de quien está delante de un nodo que sí la tomó, y eso
 * lo tiene que saber sendAndWait, que es quien la manda de nuevo.
 */
export function getRpc(): rpc.Server {
  assertTestnet();
  if (!globalThis.__rumboRpc) {
    const server = new rpc.Server(rpcUrl(), { allowHttp: rpcUrl().startsWith("http://"), timeout: RPC_TIMEOUT_MS });
    const { httpClient } = server;
    const post = httpClient.post.bind(httpClient) as (...args: unknown[]) => Promise<{ data?: unknown }>;
    const sends = (body: unknown) => (body as { method?: unknown } | null)?.method === "sendTransaction";
    Object.assign(httpClient, { post: (...args: unknown[]) => (sends(args[1]) ? post(...args) : askWhileBusy(() => post(...args))) });
    globalThis.__rumboRpc = server;
  }
  return globalThis.__rumboRpc;
}

export function getHorizon(): Horizon.Server {
  assertTestnet();
  globalThis.__rumboHorizon ??= new Horizon.Server(horizonUrl(), { allowHttp: horizonUrl().startsWith("http://") });
  return globalThis.__rumboHorizon;
}

/**
 * La cuenta del servidor: crea los contratos y las cuentas, y manda las operaciones clásicas. De su semilla salen los
 * canales (canales.ts), por donde van las llamadas a los contratos.
 */
export function getSponsor(): Keypair {
  assertTestnet();
  return Keypair.fromSecret(requireEnv("STELLAR_SPONSOR_SECRET"));
}

/** La puerta: firma check_in y redeem. Si no hay STELLAR_GATE_SECRET, es la misma patrocinadora. */
export function getGate(): Keypair {
  const secret = getEnv("STELLAR_GATE_SECRET");
  return secret ? Keypair.fromSecret(secret) : getSponsor();
}

/**
 * El emisor de un USDC de prueba propio, si este servidor tiene su llave. El de siempre es el de Circle, que se compra
 * (más abajo): esta llave existe solo donde pnpm setup:dev tuvo que armar uno propio porque el otro no se conseguía.
 */
export function getIssuer(): Keypair | null {
  const secret = getEnv("STELLAR_ISSUER_SECRET");
  return secret ? Keypair.fromSecret(secret) : null;
}

/**
 * El turno de la patrocinadora en la base, para cuando hay varias instancias (Postgres). Una transacción tarda
 * hasta un minuto en armarse, mandarse y confirmarse: el turno vence a los treinta segundos si nadie lo renueva,
 * se renueva cada diez y quien espera se rinde a los dos minutos (el escáner lo deja para el próximo intento).
 */
const SPONSOR_TURN = { ttlMs: 30_000, renewMs: 10_000, waitMs: 120_000 };
/**
 * El de cada canal dura más que una transacción (TX_TIMEOUT_SECONDS) y lo que pasa entre dos renovaciones: si una
 * instancia se cae justo después de mandar, otra no toma ese canal mientras la transacción todavía puede entrar.
 */
export const CHANNEL_TURN = { ttlMs: 75_000, renewMs: 10_000, waitMs: 120_000 };

/**
 * Una sola transacción de la patrocinadora a la vez: comparte el número de secuencia, y dos
 * pedidos a la vez lo pisarían (tx_bad_seq). Todo lo que construye y manda con ella pasa por acá.
 * En el proceso van en fila, como siempre; entre instancias, además, cada una espera el turno "sponsor"
 * de la base (src/server/compartido.ts). Con SQLite hay un solo proceso y alcanza con la fila.
 *
 * `fn` manda una sola transacción y lee la cuenta en el momento: si el nodo dio un número de secuencia viejo, se corre otra vez.
 */
export function withSponsorLock<T>(fn: () => Promise<T>): Promise<T> {
  // En Solana no hay número de secuencia que compartir: cada transacción lleva su propio blockhash.
  if (solanaEnabled()) return fn();
  const turn = () => serialized("sponsor", () => withFreshSequence(fn), SPONSOR_TURN);
  const previous = globalThis.__rumboSponsorQueue ?? Promise.resolve();
  const run = previous.then(turn, turn);
  globalThis.__rumboSponsorQueue = run.catch(() => undefined);
  return run;
}

/** El XLM de esas cuentas, en un solo pedido al nodo. Las que no existen no vienen. */
async function xlmBalances(addresses: string[]): Promise<Map<string, number>> {
  const keys = new Map(
    addresses.map((address) => {
      const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrPublicKey() }));
      return [key.toXdr("base64"), { address, key }];
    }),
  );
  const { entries } = await getRpc().getLedgerEntries(...[...keys.values()].map(({ key }) => key));
  const balances = new Map<string, number>();
  for (const { key, val } of entries) {
    const known = keys.get(key.toXdr("base64"));
    if (known && val.type === "account") balances.set(known.address, fromStroops(val.value.balance));
  }
  return balances;
}

/** Los canales de esta patrocinadora, o null si no se usan (STELLAR_CHANNELS en 0 o 1, o Solana). */
function channelPool(): ChannelPool | null {
  const count = solanaEnabled() ? 0 : channelCount();
  if (count === 0) return null;
  const sponsor = getSponsor();
  const id = `${sponsor.publicKey()}:${count}`;
  if (globalThis.__rumboChannels?.id !== id) {
    globalThis.__rumboChannels = { id, pool: new ChannelPool(sponsor, count, { balances: xlmBalances, fund: askFriendbot }, CHANNEL_TURN) };
  }
  return globalThis.__rumboChannels.pool;
}

/** Que los canales se vayan creando, sin esperarlos: al publicar un evento y al empezar cada inscripción. Nunca falla. */
export function prepareChannels(): void {
  try {
    void channelPool()?.check();
  } catch (error) {
    // Falta la llave de la patrocinadora, o STELLAR_CHANNELS no vale: lo dice la operación que la necesite.
    console.warn(`[canales] No se pudieron preparar: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Cuántas llamadas a los contratos pueden salir a la vez desde este servidor: una por canal listo, o una sola si van
 * por la patrocinadora. Nunca falla: si algo está mal puesto, lo dice la llamada que lo necesite.
 */
export async function sendingLanes(): Promise<number> {
  try {
    const pool = channelPool();
    // Un servidor recién prendido todavía no miró sus canales.
    if (pool && pool.readyCount === 0) await pool.check();
    return Math.max(1, pool?.readyCount ?? 1);
  } catch {
    return 1;
  }
}

/**
 * Corre fn con la cuenta que le toca de fuente: un canal libre, o la patrocinadora en su turno si no hay canales. Si
 * mientras se esperaba ese turno apareció un canal, se va por él. Vale lo mismo que con la patrocinadora: una sola
 * transacción, que se arma de nuevo si el número de secuencia era viejo.
 */
export async function withSource<T>(fn: (source: Keypair) => Promise<T>): Promise<T> {
  const pool = channelPool();
  if (!pool) return withSponsorLock(() => fn(getSponsor()));
  return pool.run((source) => withFreshSequence(() => fn(source)), (channelsReady) => withSponsorLock<T | typeof MOVED>(async () => (channelsReady() ? MOVED : fn(getSponsor()))));
}

export async function accountExists(publicKey: string): Promise<boolean> {
  try {
    await getRpc().getAccount(publicKey);
    return true;
  } catch {
    return false;
  }
}

/** Lo más que se le pregunta al nodo de una vez: https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries */
const MAX_LEDGER_KEYS = 200;

/** Cuáles de esas cuentas existen en la red. Si el nodo no contesta, lanza: que no conteste no quiere decir que no existan. */
export async function existingAccounts(addresses: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < addresses.length; i += MAX_LEDGER_KEYS) {
    for (const address of (await xlmBalances(addresses.slice(i, i + MAX_LEDGER_KEYS))).keys()) found.add(address);
  }
  return found;
}

/** El tiempo límite del pedido a friendbot, en ms. Se puede subir con STELLAR_FRIENDBOT_TIMEOUT_MS. */
export const FRIENDBOT_TIMEOUT_MS = 10_000;

export function friendbotTimeoutMs(): number {
  const ms = Number(getEnv("STELLAR_FRIENDBOT_TIMEOUT_MS", String(FRIENDBOT_TIMEOUT_MS)));
  return Number.isFinite(ms) && ms > 0 ? ms : FRIENDBOT_TIMEOUT_MS;
}

/** Fondea una cuenta de la red de prueba. Devuelve false si ya existía. */
export async function fundWithFriendbot(publicKey: string): Promise<boolean> {
  assertTestnet();
  if (await accountExists(publicKey)) return false;
  return askFriendbot(publicKey);
}

/**
 * Le pide XLM a friendbot: 10.000 para una cuenta nueva, y otros tantos para una que ya existe y tiene menos que eso.
 * Devuelve false si la cuenta ya tenía lo suyo.
 */
export async function askFriendbot(publicKey: string): Promise<boolean> {
  let response: Response;
  try {
    response = await fetch(`${friendbotUrl()}?addr=${encodeURIComponent(publicKey)}`, { signal: AbortSignal.timeout(friendbotTimeoutMs()) });
  } catch (error) {
    throw new Error(
      `Friendbot no contestó en ${friendbotTimeoutMs()} ms: ${friendbotUrl()}${error instanceof Error ? ` (${error.message})` : ""}`,
    );
  }
  if (!response.ok) {
    const text = await response.text();
    if (/createAccountAlreadyExist|already/i.test(text)) return false; // también "already funded to starting balance"
    throw new Error(`Friendbot no pudo fondear ${publicKey}: ${response.status} ${text.slice(0, 200)}`);
  }
  return true;
}

// ---------- El despliegue del contrato y el activo de prueba ----------

export interface DeployedEvent {
  contract: string;
  /** En la unidad mínima del activo. "0" es gratis. */
  price: string;
  feeBps: number;
  capacity: number;
  /** Cuántos beneficios canjeables tiene (de 0 a benefits - 1). */
  benefits: number;
}

export interface DeployInfo {
  asset: { code: string; issuer: string; contract: string | null } | null;
  accounts: Partial<Record<"organizer" | "treasury" | "gate" | "sponsor", string>>;
  /** Los contratos desplegados, por nombre ("free", "paid"). */
  events: Record<string, DeployedEvent>;
  raw: Record<string, unknown>;
}

/** Dónde queda lo público del despliegue del contrato. */
export function deployInfoPath(): string {
  return getEnv("RUMBO_DEPLOY_JSON") ?? path.join(repoRoot(), "contracts", "rumbo-pass", "deploy", "testnet.json");
}

/** Lee contracts/rumbo-pass/deploy/testnet.json si existe. */
export function readDeployInfo(): DeployInfo | null {
  const file = deployInfoPath();
  if (!fs.existsSync(file)) return null;
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  const text = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

  let asset: DeployInfo["asset"] = null;
  const rawAsset = raw.asset;
  if (rawAsset && typeof rawAsset === "object") {
    const a = rawAsset as Record<string, unknown>;
    const code = text(a.code);
    const issuer = text(a.issuer);
    if (code && issuer) asset = { code, issuer, contract: text(a.contract) ?? text(a.contractId) ?? text(a.sac) };
  }

  const accounts: DeployInfo["accounts"] = {};
  if (raw.accounts && typeof raw.accounts === "object") {
    for (const [key, value] of Object.entries(raw.accounts as Record<string, unknown>)) {
      const v = text(value);
      if (v && (key === "organizer" || key === "treasury" || key === "gate" || key === "sponsor")) accounts[key] = v;
    }
  }

  const events: DeployInfo["events"] = {};
  if (raw.events && typeof raw.events === "object") {
    for (const [name, value] of Object.entries(raw.events as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const e = value as Record<string, unknown>;
      const contract = text(e.contract) ?? text(e.contractId);
      if (!contract) continue;
      events[name] = {
        contract,
        price: String(e.price ?? "0"),
        feeBps: Number(e.feeBps ?? e.fee_bps ?? 0),
        capacity: Number(e.capacity ?? 0),
        benefits: Number(e.benefits ?? 0),
      };
    }
  }
  // La forma vieja, con un solo contrato arriba de todo.
  const single = text(raw.contractId) ?? text(raw.contract_id);
  if (single && Object.keys(events).length === 0) events.default = { contract: single, price: "0", feeBps: 0, capacity: 0, benefits: 0 };

  return { asset, accounts, events, raw };
}

export interface TestAsset {
  code: string;
  issuer: string;
  /** El contrato de activo (SAC) con el que cobra el contrato rumbo-pass. */
  contract: string;
  asset: Asset;
}

/** El USDC que Circle emite en la red de prueba (https://developers.circle.com/stablecoins/usdc-contract-addresses). */
export const CIRCLE_TEST_USDC = {
  code: "USDC",
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
} as const;

/**
 * El USDC con el que cobra este Rumbo: el que dice el despliegue del contrato; si falta, el de app/.env.local
 * (STELLAR_ASSET_CODE, STELLAR_ASSET_ISSUER, STELLAR_ASSET_CONTRACT); y sin configurar nada, el de Circle.
 */
export function getTestAsset(): TestAsset {
  const deploy = readDeployInfo();
  const { code, issuer } = deploy?.asset ?? {
    code: getEnv("STELLAR_ASSET_CODE", CIRCLE_TEST_USDC.code),
    issuer: getEnv("STELLAR_ASSET_ISSUER", CIRCLE_TEST_USDC.issuer),
  };
  const asset = new Asset(code, issuer);
  const contract = deploy?.asset ? deploy.asset.contract : getEnv("STELLAR_ASSET_CONTRACT");
  return { code, issuer, contract: contract ?? asset.contractId(NETWORK_PASSPHRASE), asset };
}

/**
 * El contrato de un evento desplegado: "free" o "paid" en el despliegue de muestra. Primero
 * RUMBO_CONTRACT_ID (si se pide "default" o no hay despliegue), después el despliegue.
 */
export function resolveContractId(name: "free" | "paid" | "default" = "default"): string | null {
  const deploy = readDeployInfo();
  if (name !== "default") return deploy?.events[name]?.contract ?? null;
  return getEnv("RUMBO_CONTRACT_ID") ?? deploy?.events.free?.contract ?? deploy?.events.default?.contract ?? Object.values(deploy?.events ?? {})[0]?.contract ?? null;
}

export function requireContractId(contractId: string | null | undefined): string {
  if (!contractId) {
    throw new Error("Este evento no tiene contrato en la red de prueba: desplegalo (contracts/rumbo-pass) y guardá su id en el tipo de entrada o en el evento.");
  }
  return contractId;
}

// ---------- Firmar y mandar ----------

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

export interface TxResult {
  hash: string;
  ledger: number;
  /** Lo que devolvió la función del contrato, ya convertido (scValToNative). */
  returnValue: unknown;
}

/** Un error del contrato o de la red, con el código del contrato si lo hubo ("Error(Contract, #6)"). */
export class ContractError extends Error {
  readonly code: ContractErrorCode | null;
  readonly errorName: ContractErrorName | null;
  /** El número como lo dio la red, también si es de un contrato que no es rumbo-pass. */
  readonly rawCode: number | null;
  readonly detail: string | null;

  constructor(message: string, code: number | null, detail: string | null = null) {
    const known = code !== null && code in CONTRACT_ERRORS ? (code as ContractErrorCode) : null;
    super(known ? `${message} [${CONTRACT_ERRORS[known]}]` : message);
    this.name = "ContractError";
    this.code = known;
    this.errorName = known ? CONTRACT_ERRORS[known] : null;
    this.rawCode = code;
    this.detail = detail;
  }

  is(name: ContractErrorName): boolean {
    return this.errorName === name;
  }
}

export function isContractError(error: unknown, name?: ContractErrorName): error is ContractError {
  return error instanceof ContractError && (name === undefined || error.errorName === name);
}

/** Si el contrato dijo que eso ya estaba hecho: la marca de "doble" del espejo. */
export function isAlreadyDone(error: unknown): boolean {
  return isContractError(error) && (error.errorName === "AlreadyCheckedIn" || error.errorName === "AlreadyRedeemed" || error.errorName === "AlreadyHasPass");
}

/**
 * La transacción entró y falló sin que el contrato diera un motivo: lo que se simuló ya no era lo que había en la red
 * (creció una lista, o tocó escribir en otra página). No dejó nada hecho, así que se puede simular y mandar de nuevo.
 */
export class OutdatedSimulation extends ContractError {}

function parseContractCode(text: string): number | null {
  const match = /Error\(Contract, #(\d+)\)/.exec(text);
  return match ? Number(match[1]) : null;
}

function describeEvents(events: xdr.DiagnosticEvent[] | undefined): string | null {
  const parts = (events ?? [])
    .map((event) => {
      try {
        const body = event.event.body;
        if (body.type !== "v0") return "";
        return JSON.stringify(scValToNative(body.v0.data), (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  return parts.length ? parts.join(" | ") : null;
}

/**
 * El código del contrato con el que terminó una transacción que entró y falló. No está en los datos de los eventos sino en
 * los temas de "host_fn_failed", que es el cierre de la llamada de afuera: un error de otro contrato, como el del USDC, no
 * se confunde con uno del nuestro. Sin esto, dos canjes a la vez dejaban al segundo como "error desconocido".
 */
function contractCodeOf(events: xdr.DiagnosticEvent[] | undefined): number | null {
  for (const event of events ?? []) {
    try {
      const body = event.event.body;
      if (body.type !== "v0") continue;
      const [name, error] = body.v0.topics.map((topic) => scValToNative(topic) as unknown);
      if (name !== "host_fn_failed") continue;
      const { type, code } = (error ?? {}) as { type?: unknown; code?: unknown };
      return type === "contract" && typeof code === "number" ? code : null;
    } catch {
      continue;
    }
  }
  return null;
}

function errorFromSimulation(sim: rpc.Api.SimulateTransactionErrorResponse): ContractError {
  const detail = describeEvents(sim.events);
  return new ContractError(`El contrato rechazó la operación: ${sim.error}`, parseContractCode(sim.error) ?? parseContractCode(detail ?? ""), detail);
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

/** Lo que quien manda una operación quiere saber en el camino. */
export interface SubmitHooks {
  /**
   * El hash de la transacción ya firmada, justo antes de mandarla. Si después la confirmación no llega a
   * tiempo (o se corta la respuesta), con ese hash se puede preguntar cómo terminó antes de mandar otra.
   */
  onSubmitted?: (hash: string) => void | Promise<void>;
  /**
   * El nodo contestó que está ocupado y no tomó la transacción, ni después de reintentar (TRY_AGAIN_LATER): esa
   * transacción no entró ni va a entrar, y su hash se puede olvidar.
   */
  onRejected?: () => void | Promise<void>;
}

/** No se llegó a enviar, el nodo rechazó la transacción de forma definitiva o venció sin entrar.
 * A diferencia de un timeout tras enviar, permite soltar la reserva de emisión. */
export class SubmissionRejected extends ContractError {}

/**
 * El número de secuencia ya se había usado: el nodo al que se le preguntó por la cuenta todavía no conocía su última transacción. La que
 * se mandó con ese número no entró ni va a entrar.
 */
export class StaleSequence extends SubmissionRejected {}

/** Lo que se espera antes de volver a leer la cuenta: un ledger cierra cada cinco segundos, y los nodos se ponen al día enseguida. */
const SEQUENCE_DELAYS_MS: readonly number[] = [1000, 3000, 5000];

/** Corre `send` de nuevo mientras el número de secuencia sea viejo. Cada vez lee la cuenta, arma la transacción y la manda. */
export async function withFreshSequence<T>(send: () => Promise<T>, sleep: (ms: number) => Promise<void> = sleepMs): Promise<T> {
  for (const delay of SEQUENCE_DELAYS_MS) {
    try {
      return await send();
    } catch (error) {
      if (!(error instanceof StaleSequence)) throw error;
    }
    await sleep(delay);
  }
  return send();
}

/** El gancho corre justo antes del envío, después de preparar, simular y firmar. Si falla, no se manda nada. */
export async function trackIssuance<T>(fn: (hooks: SubmitHooks) => Promise<T>, hooks: SubmitHooks = {}): Promise<T> {
  let submitted = false;
  try {
    return await fn({ ...hooks, onSubmitted: async (hash) => { await hooks.onSubmitted?.(hash); submitted = true; } });
  } catch (error) {
    // LeaseLost: se perdió el turno del canal, y lo que quedó corriendo todavía puede mandarla.
    if (submitted || error instanceof LeaseLost || (isContractError(error) && error.code !== null)) throw error;
    throw new SubmissionRejected(error instanceof Error ? error.message : String(error), null);
  }
}

/** Cuánto vale una transacción armada: después de esto la red ya no la incluye. */
export const TX_TIMEOUT_SECONDS = 60;
/** Una de Solana vale uno o dos minutos: pasado esto, la que no figura ya no va a entrar. */
export const SOLANA_SETTLE_MS = 5 * 60_000;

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

  const sim = await server.simulateTransaction(tx, undefined, presigned.length > 0 ? "enforce" : undefined);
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

  return sendAndWait(server, built, hooks);
}

/** Lo que sendAndWait necesita de la conexión con la red (las pruebas pasan una de mentira). */
export interface TxSender {
  sendTransaction(tx: Transaction): Promise<rpc.Api.SendTransactionResponse>;
  pollTransaction(hash: string, options?: { attempts?: number }): Promise<rpc.Api.GetTransactionResponse>;
}

/**
 * Las esperas entre un intento de mandar y el siguiente cuando el nodo contesta TRY_AGAIN_LATER (tiene la
 * cola llena): en total unos veintitrés segundos, menos de lo que vale la transacción (TX_TIMEOUT_SECONDS).
 */
export const SEND_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 8000, 8000];

const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Manda una transacción ya firmada y espera cómo termina. El nodo puede contestar:
 *  - PENDING: la aceptó, se espera el resultado por su hash.
 *  - DUPLICATE: ya la tenía (un intento anterior llegó, aunque su respuesta se perdió): "ya está en camino",
 *    se sigue esperando el resultado por su hash, igual que con PENDING.
 *  - TRY_AGAIN_LATER: está ocupado y no la tomó. No es un error de la transacción: se vuelve a mandar la
 *    misma, con espera creciente. Si sigue ocupado, queda como "reintentá después" (un error sin código de
 *    contrato, que el escáner deja pendiente) y avisa con onRejected, porque esa transacción no entró ni va a entrar.
 *  - ERROR: la rechazó. Si fue por un número de secuencia viejo, lanza StaleSequence, y quien la armó arma otra.
 *  - Nada, porque la conexión se cortó: pudo haberla tomado. Se vuelve a mandar la misma, que no la repite
 *    (https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/sendTransaction), y desde ahí solo vale lo
 *    que se sepa por su hash: un ERROR de secuencia puede querer decir que la primera ya entró.
 * No termina hasta saber cómo le fue o hasta que venza, aunque el nodo no conteste: quien llama suelta la cuenta al
 * volver, y la siguiente transacción saldría con el mismo número de secuencia mientras esta todavía puede entrar.
 * Si venció, lanza SubmissionRejected cuando el nodo asegura que no entró, y un error sin código cuando no se sabe.
 */
export async function sendAndWait(
  server: TxSender,
  built: Transaction,
  hooks: SubmitHooks = {},
  options: { delaysMs?: readonly number[]; sleep?: (ms: number) => Promise<void> } = {},
): Promise<TxResult> {
  const delays = options.delaysMs ?? SEND_RETRY_DELAYS_MS;
  const sleep = options.sleep ?? sleepMs;
  const hash = Buffer.from(built.hash()).toString("hex");
  const startedMs = Date.now();
  const expiresMs = Number(built.timeBounds?.maxTime ?? 0) * 1000;
  let cut: unknown = null;
  const send = async () => {
    try {
      return await server.sendTransaction(built);
    } catch (error) {
      cut = error;
      return null;
    }
  };
  let sent = await send();
  for (const delay of delays) {
    if (sent && sent.status !== "TRY_AGAIN_LATER") break;
    if (cut !== null && expiresMs > 0 && Date.now() >= expiresMs) break;
    await sleep(delay);
    sent = await send();
  }
  if (cut === null && sent?.status === "TRY_AGAIN_LATER") {
    await hooks.onRejected?.();
    throw new SubmissionRejected("La red está ocupada y no tomó la transacción: reintentá más tarde", null);
  }
  if (cut === null && sent?.status === "ERROR") {
    const result = sent.errorResult ? sent.errorResult.result.type : sent.status;
    const Failure = result === "txBadSeq" ? StaleSequence : SubmissionRejected;
    throw new Failure(`La red no aceptó la transacción (${result})`, null, describeEvents(sent.diagnosticEvents));
  }

  // Si el nodo no contesta no se sabe nada, igual que si no la conoce. Que no la conozca es definitivo ("expired") recién
  // cuando vio un ledger posterior al vencimiento y tiene todos los que cerraron desde que se mandó:
  // https://developers.stellar.org/docs/build/guides/transactions/submit-transaction-wait#wait-for-the-result
  const ask = async (attempts: number) => {
    try {
      const answer = await server.pollTransaction(hash, { attempts });
      if (answer.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) return answer;
      const sawExpiry = expiresMs > 0 && Number(answer.latestLedgerCloseTime) * 1000 > expiresMs;
      return sawExpiry && Number(answer.oldestLedgerCloseTime) * 1000 < startedMs ? "expired" : "missing";
    } catch (error) {
      cut = error;
      return "cut";
    }
  };
  let final = await ask(40);
  while (final === "cut" && Date.now() < expiresMs) {
    await sleep(1000);
    final = await ask(Math.min(40, Math.max(1, Math.ceil((expiresMs - Date.now()) / 1000))));
  }
  if ((final === "missing" || final === "cut") && expiresMs > 0) {
    // Cuarenta sondeos son unos cuarenta segundos, y la transacción vale sesenta: si todavía no se sabe de ella, se
    // espera a que venza antes de darla por perdida. Después, ocho segundos alcanzan para que el nodo vea cerrar otro ledger.
    await sleep(Math.min(Math.max(0, expiresMs - Date.now()) + 2_000, (TX_TIMEOUT_SECONDS + 5) * 1000));
    final = await ask(8);
    for (let i = 0; i < 3 && final === "cut"; i++) {
      await sleep(1000);
      final = await ask(8);
    }
  }
  if (final === "expired") throw new SubmissionRejected(`La transacción ${hash} no se confirmó y ya venció: no entró`, null);
  if (typeof final === "string") {
    throw new ContractError(`La transacción ${hash} no se confirmó a tiempo`, null, cut === null ? null : cut instanceof Error ? cut.message : String(cut));
  }
  if (final.status === rpc.Api.GetTransactionStatus.SUCCESS) {
    return { hash, ledger: final.ledger, returnValue: final.returnValue ? scValToNative(final.returnValue) : undefined };
  }
  const detail = describeEvents(final.diagnosticEventsXdr);
  const code = contractCodeOf(final.diagnosticEventsXdr) ?? parseContractCode(detail ?? "");
  const Failure = code === null ? OutdatedSimulation : ContractError;
  throw new Failure(`La transacción falló en la red (${final.resultXdr.result.type})`, code, detail);
}

/** Cómo terminó una transacción mandada: entró bien, entró y falló, o la red no la conoce (todavía, o nunca). */
export type TxOutcome = "success" | "failed" | "missing";

export async function transactionOutcome(hash: string): Promise<TxOutcome> {
  // Una firma de Solana se pregunta siempre allá, aunque este servidor ya haya vuelto a la otra red.
  if (isSolanaSignature(hash)) return (await getSolanaPass()).outcome(hash);
  const tx = await getRpc().getTransaction(hash);
  if (tx.status === rpc.Api.GetTransactionStatus.SUCCESS) return "success";
  if (tx.status === rpc.Api.GetTransactionStatus.FAILED) return "failed";
  return "missing";
}

/** Construye una transacción de contrato con esa cuenta como fuente. Consume un número de secuencia. */
export async function buildInvoke(contractId: string, fn: ContractFn, args: xdr.ScVal[], source: Keypair = getSponsor()): Promise<Transaction> {
  const account = await getRpc().getAccount(source.publicKey());
  return new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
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
    const attempt = async () => submitSponsored(await buildInvoke(contractId, fn, args, source), signers, hooks, presigned, source);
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

/** Lo que se ofrece por cada operación clásica, en stroops: diez veces el mínimo. La red cobra lo que haga falta, no más. */
const CLASSIC_FEE = "1000";

/**
 * Manda operaciones clásicas (líneas de confianza, pagos) con la patrocinadora como fuente, que paga
 * la comisión. Cada operación con otra `source` necesita la firma de esa cuenta: van en `signers`.
 */
export function submitClassic(operations: xdr.Operation[], signers: Keypair[] = []): Promise<{ hash: string }> {
  return withSponsorLock(async () => {
    const sponsor = getSponsor();
    const account = await getRpc().getAccount(sponsor.publicKey());
    const builder = new TransactionBuilder(account, { fee: CLASSIC_FEE, networkPassphrase: NETWORK_PASSPHRASE }).setTimeout(60);
    for (const op of operations) builder.addOperation(op);
    const tx = builder.build();
    const extra = signers.filter((k) => k.publicKey() !== sponsor.publicKey());
    tx.sign(sponsor, ...extra);
    try {
      const result = await getHorizon().submitTransaction(tx);
      return { hash: result.hash };
    } catch (error) {
      const message = `La red rechazó la operación: ${describeHorizonError(error)}`;
      throw message.includes("tx_bad_seq") ? new StaleSequence(message, null) : new Error(message);
    }
  });
}

/** Lo más que entra en una transacción clásica: https://developers.stellar.org/docs/tools/lab/transactions#operations */
export const MAX_OPERATIONS = 100;

/**
 * Crea esas cuentas en una sola transacción: entran todas o ninguna, y si no entraron lanza. El XLM lo pone la
 * patrocinadora, pero la manda un canal: así no le ocupa el turno a quien publica un evento o compra una entrada.
 */
export async function createAccounts(addresses: string[]): Promise<TxResult> {
  await keepSponsorFunded();
  return withSource(async (source) => {
    const sponsor = getSponsor();
    const account = await getRpc().getAccount(source.publicKey());
    const builder = new TransactionBuilder(account, { fee: CLASSIC_FEE, networkPassphrase: NETWORK_PASSPHRASE }).setTimeout(TX_TIMEOUT_SECONDS);
    for (const destination of addresses) builder.addOperation(Operation.createAccount({ destination, startingBalance: NEW_ACCOUNT_XLM, source: sponsor.publicKey() }));
    const tx = builder.build();
    tx.sign(source);
    if (source.publicKey() !== sponsor.publicKey()) tx.sign(sponsor);
    return sendAndWait(getRpc(), tx);
  });
}

function describeHorizonError(error: unknown): string {
  const data = (error as { response?: { data?: { extras?: { result_codes?: unknown }; detail?: string } } })?.response?.data;
  if (data?.extras?.result_codes) return JSON.stringify(data.extras.result_codes);
  if (data?.detail) return data.detail;
  return error instanceof Error ? error.message : String(error);
}

/** Si la cuenta ya tiene línea de confianza con el activo. */
export async function hasTrustline(publicKey: string, asset: Asset): Promise<boolean> {
  try {
    const account = await getHorizon().loadAccount(publicKey);
    return account.balances.some((b) => "asset_code" in b && b.asset_code === asset.getCode() && b.asset_issuer === asset.getIssuer());
  } catch {
    return false;
  }
}

/** El saldo de un activo en una cuenta, como texto ("100.0000000"), o null sin línea de confianza. */
export async function getBalance(publicKey: string, asset: Asset): Promise<string | null> {
  const account = await getHorizon().loadAccount(publicKey);
  const balance = account.balances.find((b) => "asset_code" in b && b.asset_code === asset.getCode() && b.asset_issuer === asset.getIssuer());
  return balance ? balance.balance : null;
}

/** El XLM que una cuenta puede gastar: su saldo sin la reserva que la red le pide ni lo que ya ofreció en venta. */
export async function spendableXlm(publicKey: string): Promise<number> {
  const account = await getHorizon().loadAccount(publicKey);
  const native = account.balances.find((b) => b.asset_type === "native");
  const entries = 2 + account.subentry_count + account.num_sponsoring - account.num_sponsored;
  return Number(native?.balance ?? 0) - Number(native && "selling_liabilities" in native ? native.selling_liabilities : 0) - entries * 0.5;
}

// ---------- La patrocinadora, que no se quede sin XLM ----------

/** Con menos que esto, la patrocinadora le pide otros 10.000 XLM a friendbot. */
export const SPONSOR_LOW_XLM = 5_000;
/** Lo que la patrocinadora no gasta en USDC: es lo que paga la comisión de cada inscripción, entrada y canje. */
export const SPONSOR_FLOOR_XLM = 1_000;
/** Lo más que la patrocinadora pone en una sola compra de USDC. */
export const SPONSOR_MAX_PURCHASE_XLM = 1_000;
/** Cada cuánto, como mucho, se mira el saldo de la patrocinadora. */
const SPONSOR_CHECK_MS = 60_000;
let sponsorCheckedAt = 0;

/**
 * SOLO RED DE PRUEBA. Si a la patrocinadora le queda poco XLM, friendbot la recarga. Mira una vez por minuto como
 * mucho, y nunca falla: si friendbot no contesta queda en el registro y se vuelve a intentar con la próxima cuenta.
 */
export async function keepSponsorFunded(): Promise<void> {
  if (Date.now() - sponsorCheckedAt < SPONSOR_CHECK_MS) return;
  sponsorCheckedAt = Date.now();
  try {
    assertTestnet();
    const sponsor = getSponsor().publicKey();
    const xlm = await spendableXlm(sponsor);
    if (xlm >= SPONSOR_LOW_XLM) return;
    if (await askFriendbot(sponsor)) console.warn(`[cuentas] A la patrocinadora le quedaban ${xlm.toFixed(0)} XLM: friendbot la recargó`);
  } catch (error) {
    console.warn(`[cuentas] No se pudo revisar o recargar el saldo de la patrocinadora: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// ---------- El USDC de prueba, comprado con XLM ----------
//
// Nadie de acá emite el USDC de Circle. En la red de prueba se consigue como en la de verdad: cambiando otra cosa por
// él. El XLM lo da friendbot, y un pago con conversión (path payment) lo cambia en el momento contra las ofertas y los
// pozos de liquidez de la propia red: se fija lo exacto que llega y un tope de lo que se paga.

/** Cuánto USDC de prueba recibe una cuenta nueva: dos entradas de muestra. Se cambia con RUMBO_INITIAL_TEST_USDC. */
export function initialTestUsdc(): number {
  const amount = Number(getEnv("RUMBO_INITIAL_TEST_USDC", "20"));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** Lo que se acepta pagar por encima de la cotización: el precio se puede mover entre cotizar y comprar. */
export const USDC_PRICE_MARGIN = 1.05;
/** Con más XLM que esto por cada USDC, el precio está fuera de lugar y no se compra (el 26-dic-2026 eran 0,6). */
export const MAX_XLM_PER_USDC = 20;
/** Lo que se espera una cotización, y cuántas veces se pide si la red no contesta. */
const QUOTE_TIMEOUT_MS = 6_000;
const QUOTE_ATTEMPTS = 2;

/** no_path: nadie vende. price: el precio está fuera de lugar. no_funds: quien paga no tiene XLM. network: la red no contestó. */
export type UsdcProblem = "no_path" | "price" | "no_funds" | "network";

/** No se pudo conseguir USDC de prueba. Es de la red de prueba y de su mercado: no dice nada del evento ni de la persona. */
export class UsdcUnavailable extends Error {
  readonly reason: UsdcProblem;
  constructor(reason: UsdcProblem, message: string) {
    super(message);
    this.name = "UsdcUnavailable";
    this.reason = reason;
  }
}

const amountText = (stroops: bigint): string => `${stroops / 10n ** BigInt(ASSET_DECIMALS)}.${String(stroops % 10n ** BigInt(ASSET_DECIMALS)).padStart(ASSET_DECIMALS, "0")}`;

export interface UsdcQuote {
  /** Lo que cuesta ahora, en XLM. */
  xlm: number;
  /** Lo más que se paga, con el margen, como lo pide la operación ("12.6382413"). */
  sendMax: string;
  /** Los activos por los que pasa el cambio. Vacío, va directo. */
  path: Asset[];
}

/** Cuánto XLM cuesta ahora recibir `amount` del USDC de prueba. Lanza UsdcUnavailable si no hay camino o el precio no sirve. */
export async function quoteUsdc(amount: number, asset: Asset = getTestAsset().asset): Promise<UsdcQuote> {
  assertTestnet();
  const query = new URLSearchParams({
    source_assets: "native",
    destination_asset_type: asset.getAssetType(),
    destination_asset_code: asset.getCode(),
    destination_asset_issuer: asset.getIssuer() ?? "",
    destination_amount: amountText(toStroops(amount)),
  });
  type PathAsset = { asset_type: string; asset_code?: string; asset_issuer?: string };
  type PathRecord = { source_asset_type: string; source_amount: string; path: PathAsset[] };
  let records: PathRecord[] | null = null;
  let problem = "";
  for (let attempt = 0; records === null && attempt < QUOTE_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(`${horizonUrl()}/paths/strict-receive?${query}`, { signal: AbortSignal.timeout(QUOTE_TIMEOUT_MS) });
      if (response.ok) records = ((await response.json()) as { _embedded: { records: PathRecord[] } })._embedded.records;
      else problem = `contestó ${response.status}`;
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
  }
  if (records === null) throw new UsdcUnavailable("network", `Horizon no dio el precio del USDC de prueba: ${problem}`);
  const best = records.filter((r) => r.source_asset_type === "native" && Number(r.source_amount) > 0).sort((a, b) => Number(a.source_amount) - Number(b.source_amount))[0];
  if (!best) throw new UsdcUnavailable("no_path", `Nadie cambia XLM por ${amount} ${asset.getCode()}:${asset.getIssuer()} en la red de prueba`);
  const xlm = Number(best.source_amount);
  if (xlm / amount > MAX_XLM_PER_USDC) throw new UsdcUnavailable("price", `Recibir ${amount} USDC de prueba cuesta ${xlm} XLM: el precio está fuera de lugar`);
  return {
    xlm,
    sendMax: (xlm * USDC_PRICE_MARGIN).toFixed(ASSET_DECIMALS),
    path: best.path.map((step) => (step.asset_type === "native" ? Asset.native() : new Asset(step.asset_code!, step.asset_issuer!))),
  };
}

/** La operación que le deja USDC a una cuenta, y la llave que la firma. Se manda con submitClassic, sola o con otras. */
export interface UsdcPurchase {
  operation: xdr.Operation;
  signer: Keypair;
}

/** El emisor, si el USDC de este Rumbo es uno propio: entonces no hay nada que comprar, lo manda él. */
export function ownUsdcIssuer(): Keypair | null {
  const issuer = getIssuer();
  return issuer && issuer.publicKey() === getTestAsset().issuer ? issuer : null;
}

/**
 * La única forma en que una cuenta consigue USDC de prueba: `payer` cambia su XLM por lo exacto que tiene que llegar a
 * `destination`. La cuenta que recibe ya tiene que aceptar el USDC (o hacerlo antes, en la misma transacción).
 * `available` es el XLM que se sabe que tiene quien paga (el de una cuenta que friendbot acaba de crear); si no, se
 * mira. Lanza UsdcUnavailable sin haber tocado nada.
 */
export async function buyUsdc(args: { destination: string; amount: number; payer: Keypair; available?: number }): Promise<UsdcPurchase> {
  const { destination, payer } = args;
  const test = getTestAsset();
  const amount = amountText(toStroops(args.amount));
  const issuer = ownUsdcIssuer();
  if (issuer) return { operation: Operation.payment({ destination, asset: test.asset, amount, source: issuer.publicKey() }), signer: issuer };

  const quote = await quoteUsdc(args.amount, test.asset);
  const cost = Number(quote.sendMax);
  const paysSponsor = payer.publicKey() === getSponsor().publicKey();
  if (paysSponsor) {
    if (cost > SPONSOR_MAX_PURCHASE_XLM) throw new UsdcUnavailable("no_funds", `${amount} USDC cuestan ${cost} XLM, más de lo que la patrocinadora pone en una compra`);
    await keepSponsorFunded();
  }
  let available: number;
  try {
    available = args.available ?? (await spendableXlm(payer.publicKey()));
  } catch (error) {
    throw new UsdcUnavailable("network", `No se pudo leer el saldo de ${payer.publicKey()}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (available - (paysSponsor ? SPONSOR_FLOOR_XLM : 0) < cost) {
    throw new UsdcUnavailable("no_funds", `${payer.publicKey()} tiene ${available} XLM para gastar y ${amount} USDC cuestan hasta ${cost}`);
  }
  return {
    operation: Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: quote.sendMax,
      destination,
      destAsset: test.asset,
      destAmount: amount,
      path: quote.path,
      source: payer.publicKey(),
    }),
    signer: payer,
  };
}

/** Si la red contestó que la transacción clásica no entra (con su código): seguro que no entró, y se puede mandar otra. */
const wasRejected = (error: unknown): boolean => error instanceof Error && /"transaction":"tx_/.test(error.message);

/** El activo con el que cobra cada contrato. No cambia nunca: se pregunta una vez por proceso. */
const contractAssets = new Map<string, string>();

/**
 * Si un contrato cobra con otro activo que el de este Rumbo: es el caso de un evento que se publicó antes de cambiar de
 * USDC. Ahí nadie puede comprar, porque las cuentas reciben el USDC de ahora. Lanza si la red no contesta.
 */
export async function chargesOtherAsset(contractId: string): Promise<boolean> {
  if (solanaEnabled()) return false;
  let asset = contractAssets.get(contractId);
  if (!asset) {
    asset = (await rumboPass.info(contractId)).asset;
    contractAssets.set(contractId, asset);
  }
  return asset !== getTestAsset().contract;
}

/**
 * Con qué XLM arranca una cuenta que crea la patrocinadora (las de repuesto, y la propia de alguien cuando Pollar todavía
 * no la creó): la reserva de la cuenta (1) y la de una línea de confianza (0,5), con algo de sobra. La firma del contrato no gasta XLM
 * de la persona: la comisión la paga siempre el servidor.
 */
export const NEW_ACCOUNT_XLM = "2";

/**
 * Después de una operación clásica que falló, mira cada cinco segundos, hasta treinta, si igual pasó lo que se
 * buscaba. Horizon a veces se corta esperando ("Your transaction submission request has timed out") y la
 * transacción entra igual unos segundos después; o lo hizo otro (Pollar creó la cuenta entre la pregunta y el pedido).
 */
async function settledAnyway(check: () => Promise<boolean>, attempts = 6, everyMs = 5000): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    if (await check().catch(() => false)) return true;
    await sleepMs(everyMs);
  }
  return false;
}

/**
 * Lo que necesita una cuenta propia (la de Pollar) antes de inscribirse. Es un objeto para que las pruebas sin
 * red lo reemplacen, como rumboPass.
 */
export const walletChain = {
  /**
   * Que la cuenta exista en la red. Pollar la crea al entrar; si todavía no llegó (o falló), la crea la
   * patrocinadora. Devuelve true si la creó acá.
   */
  async ensureAccount(address: string): Promise<boolean> {
    // En Solana la cuenta de la persona no necesita existir: paga todo el servidor.
    if (solanaEnabled()) return false;
    if (await accountExists(address)) return false;
    await keepSponsorFunded();
    try {
      await submitClassic([Operation.createAccount({ destination: address, startingBalance: NEW_ACCOUNT_XLM })]);
      return true;
    } catch (error) {
      if (await settledAnyway(() => accountExists(address))) return false;
      throw error;
    }
  },
  /** Si la cuenta ya acepta el USDC de prueba. La línea de confianza la agrega la persona (con Pollar, setTrustline). */
  hasTestTrustline(address: string): Promise<boolean> {
    if (solanaEnabled()) return Promise.resolve(true);
    return hasTrustline(address, getTestAsset().asset);
  },
  /**
   * SOLO RED DE PRUEBA. Que a la cuenta le alcance para la entrada: si le falta USDC de prueba, se compra. Con la llave
   * de la cuenta (`owner`, el modo de prueba) lo paga con su propio XLM y se lleva el saldo inicial. Si no le alcanza,
   * o es una cuenta propia (el servidor no puede firmar por ella), lo paga la patrocinadora y le manda lo justo.
   * Lanza UsdcUnavailable si no hubo forma.
   */
  async topUpTestUsdc(address: string, minimum: number, owner?: Keypair): Promise<void> {
    // En Solana la compra misma acuña el saldo de prueba que le falta a quien compra.
    if (solanaEnabled()) return;
    assertTestnet();
    const { asset } = getTestAsset();
    const balance = await getBalance(address, asset);
    const missing = fromStroops(toStroops(minimum) - toStroops(balance ?? "0"));
    if (missing <= 0) return;
    // Una cuenta de antes de cambiar de USDC todavía no acepta el de ahora.
    const accept = owner && balance === null ? [Operation.changeTrust({ asset, source: address })] : [];
    const attempts: { payer: Keypair; amount: number }[] = [
      ...(owner ? [{ payer: owner, amount: Math.max(initialTestUsdc(), missing) }] : []),
      // Dos veces: si el precio se movió más que el margen, la segunda va con el precio nuevo.
      { payer: getSponsor(), amount: missing },
      { payer: getSponsor(), amount: missing },
    ];
    let problem: unknown;
    for (const { payer, amount } of attempts) {
      try {
        const purchase = await buyUsdc({ destination: address, amount, payer });
        await submitClassic([...accept, purchase.operation], owner && owner !== purchase.signer ? [owner, purchase.signer] : [purchase.signer]);
        return;
      } catch (error) {
        problem = error;
        // Sin mercado o sin red, otra cuenta que pague no cambia nada.
        if (error instanceof UsdcUnavailable) {
          if (error.reason === "no_funds" && payer === owner) continue;
          throw error;
        }
        if (wasRejected(error)) continue;
        // La red no dijo cómo terminó: se mira si llegó antes de rendirse, y no se compra dos veces.
        if (await settledAnyway(async () => Number((await getBalance(address, asset)) ?? 0) >= minimum)) return;
        break;
      }
    }
    throw new UsdcUnavailable("network", problem instanceof Error ? problem.message : String(problem));
  },
};

// ---------- El contrato rumbo-pass ----------

/** En Solana no hay cuenta propia que firme en su dispositivo: inscribe y cobra el servidor con la cuenta de prueba. */
const SOLANA_NO_OWN_ACCOUNT = "En Solana no hay cuenta propia que firme en su dispositivo: la inscripción la firma el servidor (RUMBO_CHAIN=solana).";

const addressArg = (address: string): xdr.ScVal => new Address(address).toScVal();
const u32Arg = (value: number): xdr.ScVal => nativeToScVal(value, { type: "u32" });

/** La puerta firma aparte, aunque sea la misma patrocinadora: la fuente suele ser un canal. Si es ella, alcanza con el sobre. */
const gateSigners = (): AuthSigner[] => [keypairSigner(getGate())];

/**
 * Las funciones del contrato, con la firma que les corresponde. El primer argumento es siempre el
 * contrato del evento (el del tipo de entrada, o el del evento). Devuelven lo que devuelve el contrato.
 */
export const rumboPass = {
  /** Inscripción gratis. Firma la persona. Devuelve el número de pase. */
  async register(contractId: string, attendee: string, signer: AuthSigner, hooks?: SubmitHooks): Promise<TxResult & { number: number }> {
    // En Solana la inscripción gratis la firma solo el servidor: la persona no firma nada.
    // El número y el cupo se leen antes de mandar: entre instancias, un turno por tipo en la base.
    if (solanaEnabled()) return serialized(`solana-type:${contractId}`, async () => (await getSolanaPass()).register(contractId, attendee, hooks), SPONSOR_TURN);
    const result = await trackIssuance((tracked) => invoke(contractId, CONTRACT_FN.register, [addressArg(attendee)], [signer], tracked), hooks);
    return { ...result, number: Number(result.returnValue) };
  },
  /** Entrada paga: cobra en USDC de prueba y reparte en la misma operación. Firma quien compra. Devuelve el número de pase. */
  async buy(contractId: string, buyer: string, signer: AuthSigner, hooks?: SubmitHooks): Promise<TxResult & { number: number }> {
    if (solanaEnabled()) {
      const seed = signer.secretSeed;
      if (!seed) throw new SubmissionRejected(`En Solana la compra la firma quien compra: falta la semilla de la cuenta ${buyer}`, null);
      return serialized(`solana-type:${contractId}`, async () => (await getSolanaPass()).buy(contractId, buyer, seed, hooks), SPONSOR_TURN);
    }
    const result = await trackIssuance((tracked) => invoke(contractId, CONTRACT_FN.buy, [addressArg(buyer)], [signer], tracked), hooks);
    return { ...result, number: Number(result.returnValue) };
  },
  /**
   * register o buy de una cuenta propia, paso 1: lo que la persona tiene que autorizar en su dispositivo, sin
   * firmar. Si el contrato no lo va a aceptar (sin lugares, ya tiene pase, sin saldo), falla acá, como register.
   */
  prepare(contractId: string, fn: "register" | "buy", account: string): Promise<PreparedAuth> {
    if (solanaEnabled()) return Promise.reject(new Error(SOLANA_NO_OWN_ACCOUNT));
    return prepareExternalAuth(contractId, CONTRACT_FN[fn], [addressArg(account)], account);
  },
  /** Paso 2: con la autorización ya firmada por la persona, el servidor arma, paga y manda. Devuelve el número de pase. */
  async submitSigned(contractId: string, fn: "register" | "buy", account: string, entry: xdr.SorobanAuthorizationEntry, hooks?: SubmitHooks): Promise<TxResult & { number: number }> {
    if (solanaEnabled()) throw new Error(SOLANA_NO_OWN_ACCOUNT);
    const result = await trackIssuance((tracked) => invokePresigned(contractId, CONTRACT_FN[fn], [addressArg(account)], [entry], tracked), hooks);
    return { ...result, number: Number(result.returnValue) };
  },
  /**
   * Si es seguro que esa inscripción, mandada a esa hora, no entró ni va a entrar. En Stellar lo asegura un nodo que ya vio
   * cerrar un ledger después de que venció: uno atrasado tampoco la conoce, y puede haber entrado. En Solana no hay cómo
   * saber hasta dónde vio el nodo, y se espera de sobra. Después hay que mirar si la cuenta tiene su credencial: el nodo se
   * olvida de las transacciones a los pocos días, y el contrato no.
   */
  async neverLanded(hash: string, sentAt: string): Promise<boolean> {
    const sent = Date.parse(sentAt);
    if (isSolanaSignature(hash)) return (await (await getSolanaPass()).outcome(hash)) !== "success" && Date.now() - sent > SOLANA_SETTLE_MS;
    const tx = await getRpc().getTransaction(hash);
    if (tx.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) return tx.status === rpc.Api.GetTransactionStatus.FAILED;
    return Number(tx.latestLedgerCloseTime) * 1000 > sent + TX_TIMEOUT_SECONDS * 1000;
  },
  /** La entrada, una sola vez. La marca la puerta. Devuelve en qué lugar entró (el primero es 1). */
  async checkIn(contractId: string, attendee: string, hooks: SubmitHooks = {}): Promise<TxResult & { arrival: number }> {
    if (solanaEnabled()) return (await getSolanaPass()).checkIn(contractId, attendee, hooks);
    const result = await invoke(contractId, CONTRACT_FN.checkIn, [addressArg(attendee), addressArg(getGate().publicKey())], gateSigners(), hooks);
    return { ...result, arrival: Number(result.returnValue) };
  },
  /** Un canje, una sola vez por pase y beneficio. Firma la puerta. Hay que haber entrado antes. */
  redeem(contractId: string, attendee: string, benefit: number, hooks: SubmitHooks = {}): Promise<TxResult> {
    if (solanaEnabled()) return getSolanaPass().then((pass) => pass.redeem(contractId, attendee, benefit, hooks));
    return invoke(contractId, CONTRACT_FN.redeem, [addressArg(attendee), u32Arg(benefit)], gateSigners(), hooks);
  },
  /**
   * Mantiene vivo el evento: la instancia, la lista de quienes entraron y el pase de cada cuenta de
   * `holders` quedan con 120 días de vida. No pide firma; la paga el servidor. Hace falta antes
   * de un evento que abrió la inscripción con más de 120 días de anticipación. Devuelve cuántos pases extendió.
   */
  async extendTtl(contractId: string, holders: string[]): Promise<TxResult & { extended: number }> {
    // En Solana las cuentas exentas de renta no vencen: no hay nada que extender.
    if (solanaEnabled()) return { hash: "", ledger: 0, returnValue: 0, extended: 0 };
    const result = await invoke(contractId, CONTRACT_FN.extendTtl, [xdr.ScVal.scvVec(holders.map(addressArg))]);
    return { ...result, extended: Number(result.returnValue) };
  },
  async status(contractId: string, who: string): Promise<PassStatusOnChain> {
    if (solanaEnabled()) return (await getSolanaPass()).status(contractId, who);
    const value = (await readContract(contractId, CONTRACT_FN.status, [addressArg(who)])) as Partial<PassStatusOnChain> | undefined;
    return {
      has_pass: Boolean(value?.has_pass),
      number: Number(value?.number ?? 0),
      checked_in: Boolean(value?.checked_in),
      redeemed: (value?.redeemed ?? []).map(Number),
    };
  },
  /** Quienes entraron, en orden de llegada: la lista que se sortea. */
  async attendees(contractId: string): Promise<string[]> {
    if (solanaEnabled()) return (await getSolanaPass()).attendees(contractId);
    return ((await readContract(contractId, CONTRACT_FN.attendees)) ?? []) as string[];
  },
  async info(contractId: string): Promise<EventInfoOnChain> {
    if (solanaEnabled()) return (await getSolanaPass()).info(contractId);
    const value = (await readContract(contractId, CONTRACT_FN.info)) as Record<string, unknown>;
    return {
      organizer: String(value.organizer),
      treasury: String(value.treasury),
      gate: String(value.gate),
      asset: String(value.asset),
      price: BigInt((value.price as bigint | number | string) ?? 0),
      fee_bps: Number(value.fee_bps ?? 0),
      capacity: Number(value.capacity ?? 0),
      benefits: Number(value.benefits ?? 0),
      issued: Number(value.issued ?? 0),
      checked_in: Number(value.checked_in ?? 0),
    };
  },
};
