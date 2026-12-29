// In English: the only place where a booth's sale touches the network. One classic payment of Circle's test USDC, from the
// buyer's account to the booth's, in a transaction that the server pays for. No contract of ours in between.
//
// Lo único de los cobros que habla con la red: un pago del USDC de prueba de Circle, de la cuenta de la persona a la del
// stand. Es una transferencia del propio activo, sin contrato nuestro en el medio. La transacción sale por un canal
// (canales.ts), que paga la comisión: así ocho personas pagan a la vez y nadie necesita XLM.
//
//   - La cuenta de quien compra se abre con su primera compra, y si no le alcanza se le compra USDC de prueba, en la misma
//     transacción que paga. Entra todo junto o no entra nada.
//   - La transacción ya firmada se le muestra a `claim` antes de mandarla. Si contesta que no, no sale.
//   - Cómo terminó un pago se le pregunta siempre a la red, por su hash. Nunca se adivina.
import { Account, Horizon, Keypair, NotFoundError, Operation, TransactionBuilder, rpc, xdr, type Transaction } from "@stellar/stellar-sdk";
import {
  ASSET_DECIMALS,
  INCLUSION_FEE,
  NETWORK_PASSPHRASE,
  NEW_ACCOUNT_XLM,
  TX_TIMEOUT_SECONDS,
  UsdcUnavailable,
  askFriendbot,
  buyUsdc,
  fromStroops,
  getHorizon,
  getRpc,
  getTestAsset,
  initialTestUsdc,
  isBehind,
  sendAndWait,
  sleepMs,
  withSource,
  type UsdcPurchase,
} from "../stellar.ts";
import type { SignedPayment } from "./tablas.ts";

/** Un centavo, en la unidad mínima del activo. */
export const STROOPS_PER_CENT = 10n ** BigInt(ASSET_DECIMALS - 2);
/**
 * Con cuánto XLM nace la cuenta de quien compra: le alcanza para unos 150 dólares de prueba. Lo pone el servidor una sola vez
 * por credencial. Lo que pase de ahí se lo da friendbot a esa cuenta: así una sola persona no le vacía las suyas al servidor.
 */
const PURSE_XLM = 100;
/** De eso, lo que la red no deja gastar: la reserva de una cuenta que acepta un activo. */
const PURSE_RESERVE_XLM = 1.5;
/** Con cuánto margen se da por vencida una transacción: que hayan cerrado un par de ledgers después de su hora. */
const EXPIRED_MARGIN_S = 10;
/** Con cuánto margen se confía en que el nodo todavía se acuerda de cuando se armó. */
const MEMORY_MARGIN_S = 3600;
/** Cuántas veces se le pregunta a un nodo atrasado, y cada cuánto: un ledger tarda cinco segundos. */
const LAG_TRIES = 10;
const LAG_MS = 1_000;

/** Lo que hay en una cuenta. */
export interface Holdings {
  exists: boolean;
  /** El XLM que puede gastar, sin la reserva que la red le pide (contando ya la de aceptar el USDC). */
  spendableXlm: number;
  /** Su USDC de prueba, en la unidad mínima. Null: todavía no lo acepta. */
  usdc: bigint | null;
}

const accountKey = (key: Keypair): xdr.LedgerKey => xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: key.xdrPublicKey() }));

/**
 * Lo que hay en el libro. El nodo público son varios, y uno que todavía no vio lo último que este servidor mandó contestaría con el
 * saldo de antes de pagar, o con un número de secuencia ya usado. Para armar un pago se espera a que se ponga al día. Para mostrar un
 * saldo no (`isShown`): es mejor no decirlo que decir el de antes, o que hacer esperar a quien ya pagó.
 */
async function readLedger(keys: xdr.LedgerKey[], isShown = false): Promise<Map<string, xdr.LedgerEntryData>> {
  for (let attempt = 1; ; attempt++) {
    const { entries, latestLedger } = await getRpc().getLedgerEntries(...keys);
    const isLate = isBehind(latestLedger);
    if (isLate && isShown) throw new Error("El nodo que contestó todavía no vio lo último que se mandó");
    if (!isLate || attempt === LAG_TRIES) return new Map(entries.map(({ key, val }) => [key.toXdr("base64"), val]));
    await sleepMs(LAG_MS);
  }
}

/** Varias cuentas en un solo pedido al nodo. */
async function readHoldings(addresses: string[], isShown = false): Promise<Holdings[]> {
  const { asset } = getTestAsset();
  const keys = addresses.map((address) => {
    const key = Keypair.fromPublicKey(address);
    return { account: accountKey(key), trust: xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({ accountId: key.xdrAccountId(), asset: asset.toTrustLineXdrObject() })) };
  });
  const found = await readLedger(keys.flatMap(({ account, trust }) => [account, trust]), isShown);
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

/** Más XLM para la cuenta de quien ya gastó el suyo. Friendbot contesta un momento antes de que el nodo se entere. */
async function refill(address: string, before: Holdings): Promise<Holdings> {
  await askFriendbot(address);
  for (let i = 0; i < 10; i++) {
    const [has] = await readHoldings([address]);
    if (has && has.spendableXlm > before.spendableXlm) return has;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new UsdcUnavailable("network", `El nodo todavía no ve lo que friendbot le dio a ${address}`);
}

/** Lo que lleva la transacción: abrir la cuenta, aceptar el USDC y comprarlo, si hace falta, y pagar. */
async function plan(order: PaymentOrder, refilled?: Holdings): Promise<{ operations: xdr.Operation[]; signers: Keypair[] }> {
  const { payer, destination, cents } = order;
  const { asset } = getTestAsset();
  const source = payer.publicKey();
  const has = refilled ?? (await readHoldings([source]))[0]!;
  const operations: xdr.Operation[] = [];
  const signers = [payer];
  if (!has.exists) operations.push(Operation.createAccount({ destination: source, startingBalance: String(PURSE_XLM) }));
  if (has.usdc === null) operations.push(Operation.changeTrust({ asset, source }));
  const missing = BigInt(cents) * STROOPS_PER_CENT - (has.usdc ?? 0n);
  if (missing > 0n) {
    // Hacia arriba, en centavos: una compra de una millonésima no tiene sentido ni sabe escribirse.
    const missingUsdc = Number((missing + STROOPS_PER_CENT - 1n) / STROOPS_PER_CENT) / 100;
    const available = has.exists ? has.spendableXlm : PURSE_XLM - PURSE_RESERVE_XLM;
    let purchase: UsdcPurchase;
    try {
      purchase = await buyUsdc({ destination: source, amount: Math.max(initialTestUsdc(), missingUsdc), payer, available });
    } catch (error) {
      if (refilled || !(error instanceof UsdcUnavailable) || error.reason !== "no_funds") throw error;
      return plan(order, await refill(source, has));
    }
    operations.push(purchase.operation);
    if (purchase.signer !== payer) signers.push(purchase.signer);
  }
  operations.push(Operation.payment({ destination, asset, amount: amountOf(cents), source }));
  return { operations, signers };
}

/**
 * Arma y firma una transacción con esa cuenta de fuente. Vale un minuto. Por entrar ofrece lo mismo que las llamadas a los contratos
 * (stellar/red.ts): con la red llena, las que ofrecen poco vencen afuera. No es lo que se paga, casi siempre 100 stroops por operación.
 */
async function build(source: Keypair, operations: xdr.Operation[], signers: Keypair[]): Promise<Transaction> {
  const key = accountKey(source);
  const entry = (await readLedger([key])).get(key.toXdr("base64"));
  if (entry?.type !== "account") throw new Error(`La cuenta ${source.publicKey()} no está en la red`);
  const account = new Account(source.publicKey(), String(entry.value.seqNum));
  const builder = new TransactionBuilder(account, { fee: INCLUSION_FEE, networkPassphrase: NETWORK_PASSPHRASE }).setTimeout(TX_TIMEOUT_SECONDS);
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

/** Si la red ya cerró ledgers después de la hora de ese pago, según quien contesta: antes de eso, no conocerlo no prueba nada. */
const isOver = (tx: SignedPayment, latestLedgerCloseTime: number): boolean => latestLedgerCloseTime > seconds(tx.expiresAt) + EXPIRED_MARGIN_S;

/** Horizon guarda más que el nodo, pero se puede atrasar. Primero se le pregunta hasta dónde sabe, y después por el pago. */
async function outcomeInHorizon(tx: SignedPayment): Promise<PaymentOutcome> {
  const { history_latest_ledger_closed_at: latest } = await getHorizon().root();
  try {
    const found = (await getHorizon().transactions().transaction(tx.hash).call()) as Horizon.ServerApi.TransactionRecord;
    return found.successful ? { state: "paid", at: new Date(found.created_at).toISOString() } : { state: "failed" };
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
    return { state: isOver(tx, seconds(latest)) ? "failed" : "pending" };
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
   * Arma el pago, se lo muestra a `claim` y, si dice que sí, lo manda y espera. Devuelve false si no entró: `claim` dijo que no, y
   * no salió nada, o salió y la red no la tomó. Después de `claim`, cómo terminó lo dice siempre `outcome`, también si esto lanza.
   */
  async pay(order: PaymentOrder, claim: (tx: SignedPayment) => Promise<boolean>): Promise<boolean> {
    // Lo que se lee y se cotiza va antes de tomar el canal: mientras tanto paga otra persona.
    const { operations, signers } = await plan(order);
    let isSent = false;
    return withSource(async (source) => {
      // withSource corre esto de nuevo si el número de secuencia era viejo o si la transacción venció, para que se arme otra. Un
      // pago no: la cuenta ya está tomada con el hash del primero, y se suelta recién cuando `outcome` diga que ese no entra más.
      if (isSent) return false;
      const tx = await build(source, operations, signers);
      if (!(await claim(signed(tx)))) return false;
      isSent = true;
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
    if (!isOver(tx, Number(found.latestLedgerCloseTime))) return { state: "pending" };
    if (Number(found.oldestLedgerCloseTime) + MEMORY_MARGIN_S < seconds(tx.builtAt)) return { state: "failed" };
    return outcomeInHorizon(tx);
  },

  /** El USDC de prueba de una cuenta, en la unidad mínima, para mostrarlo. Null: no existe o todavía no lo acepta. Lanza si ahora no se sabe. */
  async balance(address: string): Promise<bigint | null> {
    return (await readHoldings([address], true))[0]?.usdc ?? null;
  },
};
