// Las cuentas: si existen, cuánto tienen, y el XLM de prueba que les da friendbot. También cuida que a la patrocinadora,
// que paga por todos, no se le termine. Crear cuentas y mover plata es de clasicas.ts: acá no se firma nada.
import { Keypair, xdr, type Asset } from "@stellar/stellar-sdk";
import { assertTestnet, friendbotUrl, getEnv } from "../env.ts";
import { getHorizon, getRpc, getSponsor } from "./red.ts";

/** USDC tiene siete decimales en Stellar: 10 USDC son 100000000. */
export const ASSET_DECIMALS = 7;
export function toStroops(amount: number | string): bigint {
  const [whole = "0", fraction = ""] = String(amount).split(".");
  return BigInt(whole) * 10n ** BigInt(ASSET_DECIMALS) + BigInt(fraction.padEnd(ASSET_DECIMALS, "0").slice(0, ASSET_DECIMALS));
}
export function fromStroops(stroops: bigint | number | string): number {
  return Number(BigInt(stroops)) / 10 ** ASSET_DECIMALS;
}

/** El XLM de esas cuentas, en un solo pedido al nodo. Las que no existen no vienen. */
export async function xlmBalances(addresses: string[]): Promise<Map<string, number>> {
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

// ---------- Friendbot ----------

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
