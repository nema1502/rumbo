// In English: the only place where a booth's sale touches the network. One classic payment of Circle's test USDC, from the
// buyer's account to the booth's, in a transaction that the server pays for. No contract of ours in between.
//
// Lo único de los cobros que habla con la red: un pago del USDC de prueba de Circle, de la cuenta de la persona a la del
// stand. Es una transferencia del propio activo, sin contrato nuestro en el medio. La transacción sale por un canal
// (canales.ts), que paga la comisión: así ocho personas pagan a la vez y nadie necesita XLM.
//
//   - Si a la persona no le alcanza (o es su primera compra), la misma transacción le compra USDC de prueba antes de pagar.
//     Entra todo junto o no entra nada.
//   - La transacción ya firmada se le muestra a `claim` antes de mandarla. Si contesta que no, no sale.
//   - Cómo terminó un pago se le pregunta siempre a la red, por su hash. Nunca se adivina.
import { Asset, Horizon, Keypair, NotFoundError, Operation, TransactionBuilder, rpc, xdr, type Transaction } from "@stellar/stellar-sdk";
import {
  ASSET_DECIMALS,
  NETWORK_PASSPHRASE,
  NEW_ACCOUNT_XLM,
  TX_TIMEOUT_SECONDS,
  UsdcUnavailable,
  buyUsdc,
  fromStroops,
  getHorizon,
  getRpc,
  getTestAsset,
  initialTestUsdc,
  quoteUsdc,
  sendAndWait,
  withSource,
} from "../stellar.ts";
import type { SignedPayment } from "./tablas.ts";

/** Lo más que se ofrece por operación, en stroops. La red cobra lo que hace falta: casi siempre 100. */
const MAX_FEE = "10000";
/** Un centavo, en la unidad mínima del activo. */
export const STROOPS_PER_CENT = 10n ** BigInt(ASSET_DECIMALS - 2);
/** Lo más que pone el servidor por alguien que no tiene XLM para comprar: así una sola persona no le vacía las cuentas. */
const MAX_GIFT_USDC = 100;
/** Con cuánto margen se da por vencida una transacción: que hayan cerrado un par de ledgers después de su hora. */
const EXPIRED_MARGIN_S = 10;
/** Con cuánto margen se confía en que el nodo todavía se acuerda de cuando se armó. */
const MEMORY_MARGIN_S = 3600;

/** Lo que hay en una cuenta. */
export interface Holdings {
  exists: boolean;
  /** El XLM que puede gastar, sin la reserva que la red le pide (contando ya la de aceptar el USDC). */
  spendableXlm: number;
  /** Su USDC de prueba, en la unidad mínima. Null: todavía no lo acepta. */
  usdc: bigint | null;
}

/** Varias cuentas en un solo pedido al nodo. */
async function readHoldings(addresses: string[]): Promise<Holdings[]> {
  const { asset } = getTestAsset();
  const keys = addresses.map((address) => {
    const key = Keypair.fromPublicKey(address);
    return {
      account: xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: key.xdrPublicKey() })),
      trust: xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({ accountId: key.xdrAccountId(), asset: asset.toTrustLineXdrObject() })),
    };
  });
  const { entries } = await getRpc().getLedgerEntries(...keys.flatMap(({ account, trust }) => [account, trust]));
  const found = new Map(entries.map(({ key, val }) => [key.toXdr("base64"), val]));
  return keys.map(({ account, trust }) => {
    const accountEntry = found.get(account.toXdr("base64"));
    const trustEntry = found.get(trust.toXdr("base64"));
    const usdc = trustEntry?.type === "trustline" ? BigInt(trustEntry.value.balance) : null;
    if (accountEntry?.type !== "account") return { exists: false, spendableXlm: 0, usdc: null };
    const reserved = (2 + Number(accountEntry.value.numSubEntries) + (usdc === null ? 1 : 0)) * 0.5;
    return { exists: true, spendableXlm: Math.max(0, fromStroops(accountEntry.value.balance) - reserved), usdc };
  });
}

const amountOf = (cents: number): string => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

/** Un pago, con quien lo firma. */
export interface PaymentOrder {
  payer: Keypair;
  destination: string;
  cents: number;
}

/** Lo que lleva la transacción: aceptar el USDC y comprarlo, si hace falta, y pagar. */
async function plan({ payer, destination, cents }: PaymentOrder): Promise<{ operations: xdr.Operation[]; signers: Keypair[] }> {
  const { asset } = getTestAsset();
  const source = payer.publicKey();
  const [has] = await readHoldings([source]);
  if (!has?.exists) throw new Error(`La cuenta ${source} todavía no existe en la red`);
  const operations: xdr.Operation[] = [];
  const signers = [payer];
  if (has.usdc === null) operations.push(Operation.changeTrust({ asset, source }));
  const missing = BigInt(cents) * STROOPS_PER_CENT - (has.usdc ?? 0n);
  if (missing > 0n) {
    // Hacia arriba, en centavos: una compra de una millonésima no tiene sentido ni sabe escribirse.
    const missingUsdc = Number((missing + STROOPS_PER_CENT - 1n) / STROOPS_PER_CENT) / 100;
    try {
      const purchase = await buyUsdc({ destination: source, amount: Math.max(initialTestUsdc(), missingUsdc), payer, available: has.spendableXlm });
      operations.push(purchase.operation);
      if (purchase.signer !== payer) signers.push(purchase.signer);
    } catch (error) {
      // Una cuenta que nació sin XLM (friendbot no contestó): lo que le falta lo pone quien manda la transacción.
      if (!(error instanceof UsdcUnavailable) || error.reason !== "no_funds" || missingUsdc > MAX_GIFT_USDC) throw error;
      const quote = await quoteUsdc(missingUsdc, asset);
      operations.push(Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: quote.sendMax, destination: source, destAsset: asset, destAmount: missingUsdc.toFixed(2), path: quote.path }));
    }
  }
  operations.push(Operation.payment({ destination, asset, amount: amountOf(cents), source }));
  return { operations, signers };
}

/** Arma y firma una transacción con esa cuenta de fuente. Vale un minuto. */
async function build(source: Keypair, operations: xdr.Operation[], signers: Keypair[]): Promise<Transaction> {
  const builder = new TransactionBuilder(await getRpc().getAccount(source.publicKey()), { fee: MAX_FEE, networkPassphrase: NETWORK_PASSPHRASE }).setTimeout(TX_TIMEOUT_SECONDS);
  for (const operation of operations) builder.addOperation(operation);
  const tx = builder.build();
  tx.sign(...new Map([source, ...signers].map((key) => [key.publicKey(), key])).values());
  return tx;
}

function signed(tx: Transaction): SignedPayment {
  return { hash: Buffer.from(tx.hash()).toString("hex"), xdr: tx.toXdr(), builtAt: new Date().toISOString(), expiresAt: new Date(Number(tx.timeBounds?.maxTime) * 1000).toISOString() };
}

/** Cómo terminó un pago. "failed": no movió nada, ni lo va a mover. "pending": todavía puede entrar. */
export type PaymentOutcome = { state: "paid"; at: string } | { state: "failed" } | { state: "pending" };

const seconds = (iso: string): number => Date.parse(iso) / 1000;

async function outcomeInHorizon(hash: string): Promise<PaymentOutcome> {
  try {
    const found = (await getHorizon().transactions().transaction(hash).call()) as Horizon.ServerApi.TransactionRecord;
    return found.successful ? { state: "paid", at: new Date(found.created_at).toISOString() } : { state: "failed" };
  } catch (error) {
    if (error instanceof NotFoundError) return { state: "failed" };
    throw error;
  }
}

/** Es un objeto para que las pruebas sin red lo reemplacen, como rumboPass. */
export const chargeNetwork = {
  /** Que la cuenta del stand exista y acepte el USDC de prueba. Se puede repetir: hace solo lo que falta. */
  async openAccount(stand: Keypair): Promise<void> {
    const address = stand.publicKey();
    const missing = async (): Promise<xdr.Operation[]> => {
      const [has] = await readHoldings([address]);
      return [
        ...(has?.exists ? [] : [Operation.createAccount({ destination: address, startingBalance: NEW_ACCOUNT_XLM })]),
        ...(has && has.usdc !== null ? [] : [Operation.changeTrust({ asset: getTestAsset().asset, source: address })]),
      ];
    };
    if ((await missing()).length === 0) return;
    await withSource(async (source) => {
      const operations = await missing();
      if (operations.length === 0) return;
      try {
        await sendAndWait(getRpc(), await build(source, operations, [stand]));
      } catch (error) {
        // Pudo entrar igual, o la abrió otra instancia: si ya está todo, no pasó nada.
        if ((await missing()).length > 0) throw error;
      }
    });
  },

  /**
   * Arma el pago, se lo muestra a `claim` y, si dice que sí, lo manda y espera. Devuelve false si `claim` dijo que no: de
   * esa transacción no salió nada. Si lanza después de `claim`, no se sabe cómo terminó: lo dice `outcome`.
   */
  async pay(order: PaymentOrder, claim: (tx: SignedPayment) => Promise<boolean>): Promise<boolean> {
    // Lo que se lee y se cotiza va antes de tomar el canal: mientras tanto paga otra persona.
    const { operations, signers } = await plan(order);
    return withSource(async (source) => {
      const tx = await build(source, operations, signers);
      if (!(await claim(signed(tx)))) return false;
      await sendAndWait(getRpc(), tx);
      return true;
    });
  },

  /** Manda otra vez la misma transacción firmada. La red la reconoce por su hash: no puede entrar dos veces. */
  async resend(tx: SignedPayment): Promise<void> {
    await getRpc().sendTransaction(TransactionBuilder.fromXdr(tx.xdr, NETWORK_PASSPHRASE));
  },

  /**
   * Cómo terminó. Que el nodo no conozca un pago prueba que no entró solo si ya cerraron ledgers después de su hora y si el
   * nodo se acuerda de cuando se armó. Si ya no se acuerda, se le pregunta a Horizon, que guarda más.
   */
  async outcome(tx: SignedPayment): Promise<PaymentOutcome> {
    const found = await getRpc().getTransaction(tx.hash);
    if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) return { state: "paid", at: new Date(Number(found.createdAt) * 1000).toISOString() };
    if (found.status === rpc.Api.GetTransactionStatus.FAILED) return { state: "failed" };
    if (Number(found.latestLedgerCloseTime) <= seconds(tx.expiresAt) + EXPIRED_MARGIN_S) return { state: "pending" };
    if (Number(found.oldestLedgerCloseTime) + MEMORY_MARGIN_S < seconds(tx.builtAt)) return { state: "failed" };
    return outcomeInHorizon(tx.hash);
  },

  /** El USDC de prueba de una cuenta, en la unidad mínima. Null: no existe o todavía no lo acepta. */
  async balance(address: string): Promise<bigint | null> {
    return (await readHoldings([address]))[0]?.usdc ?? null;
  },
};
