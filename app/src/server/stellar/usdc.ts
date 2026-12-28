// El USDC de prueba: cuál es y cómo se consigue, que es comprándolo con XLM.
//
// Nadie de acá emite el USDC de Circle. En la red de prueba se consigue como en la de verdad: cambiando otra cosa por
// él. El XLM lo da friendbot, y un pago con conversión (path payment) lo cambia en el momento contra las ofertas y los
// pozos de liquidez de la propia red: se fija lo exacto que llega y un tope de lo que se paga.
import { Asset, Keypair, Operation, type xdr } from "@stellar/stellar-sdk";
import { assertTestnet, getEnv, horizonUrl } from "../env.ts";
import { ASSET_DECIMALS, SPONSOR_FLOOR_XLM, SPONSOR_MAX_PURCHASE_XLM, keepSponsorFunded, spendableXlm, toStroops } from "./cuentas.ts";
import { readDeployInfo } from "./despliegue.ts";
import { NETWORK_PASSPHRASE, getSponsor } from "./red.ts";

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
 * El emisor de un USDC de prueba propio, si este servidor tiene su llave. El de siempre es el de Circle, que se compra
 * (más abajo): esta llave existe solo donde pnpm setup:dev tuvo que armar uno propio porque el otro no se conseguía.
 */
export function getIssuer(): Keypair | null {
  const secret = getEnv("STELLAR_ISSUER_SECRET");
  return secret ? Keypair.fromSecret(secret) : null;
}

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
