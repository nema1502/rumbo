// Las operaciones clásicas de Stellar, las que no llaman a ningún contrato: pagos, líneas de confianza (submitClassic) y
// cuentas nuevas (createAccounts). El XLM lo pone la patrocinadora.
import { Operation, TransactionBuilder, type Keypair, type xdr } from "@stellar/stellar-sdk";
import { keepSponsorFunded } from "./cuentas.ts";
import { TX_TIMEOUT_SECONDS, sendAndWait, type TxResult } from "./envio.ts";
import { StaleSequence } from "./errores.ts";
import { INCLUSION_FEE, NETWORK_PASSPHRASE, getHorizon, getRpc, getSponsor } from "./red.ts";
import { withSource, withSponsorLock } from "./turnos.ts";

/**
 * Manda operaciones clásicas (líneas de confianza, pagos) con la patrocinadora como fuente, que paga
 * la comisión. Cada operación con otra `source` necesita la firma de esa cuenta: van en `signers`.
 * Con la red llena también compiten por entrar, y ofrecen lo mismo que las llamadas a los contratos, por cada operación.
 */
export function submitClassic(operations: xdr.Operation[], signers: Keypair[] = []): Promise<{ hash: string }> {
  return withSponsorLock(async () => {
    const sponsor = getSponsor();
    const account = await getRpc().getAccount(sponsor.publicKey());
    const builder = new TransactionBuilder(account, { fee: INCLUSION_FEE, networkPassphrase: NETWORK_PASSPHRASE }).setTimeout(TX_TIMEOUT_SECONDS);
    for (const op of operations) builder.addOperation(op);
    const tx = builder.build();
    const extra = signers.filter((k) => k.publicKey() !== sponsor.publicKey());
    tx.sign(sponsor, ...extra);
    try {
      const result = await getHorizon().submitTransaction(tx);
      return { hash: result.hash };
    } catch (error) {
      // Horizon deja de esperar antes de que la transacción venza, y todavía puede entrar. El nodo sabe cómo termina.
      if (hasTimedOut(error)) return { hash: (await sendAndWait(getRpc(), tx, {}, { alreadySent: true })).hash };
      const message = `La red rechazó la operación: ${describeHorizonError(error)}`;
      throw message.includes("tx_bad_seq") ? new StaleSequence(message, null) : new Error(message);
    }
  });
}

/** Lo más que entra en una transacción clásica: https://developers.stellar.org/docs/tools/lab/transactions#operations */
export const MAX_OPERATIONS = 100;

/**
 * Con qué XLM arranca una cuenta que crea la patrocinadora (las de repuesto, y la propia de alguien cuando Pollar todavía
 * no la creó): la reserva de la cuenta (1) y la de una línea de confianza (0,5), con algo de sobra. La firma del contrato no gasta XLM
 * de la persona: la comisión la paga siempre el servidor.
 */
export const NEW_ACCOUNT_XLM = "2";

/**
 * Crea esas cuentas en una sola transacción: entran todas o ninguna, y si no entraron lanza. El XLM lo pone la
 * patrocinadora, pero la manda un canal: así no le ocupa el turno a quien publica un evento o compra una entrada.
 */
export async function createAccounts(addresses: string[]): Promise<TxResult> {
  await keepSponsorFunded();
  return withSource(async (source) => {
    const sponsor = getSponsor();
    const account = await getRpc().getAccount(source.publicKey());
    const builder = new TransactionBuilder(account, { fee: INCLUSION_FEE, networkPassphrase: NETWORK_PASSPHRASE }).setTimeout(TX_TIMEOUT_SECONDS);
    for (const destination of addresses) builder.addOperation(Operation.createAccount({ destination, startingBalance: NEW_ACCOUNT_XLM, source: sponsor.publicKey() }));
    const tx = builder.build();
    tx.sign(source);
    if (source.publicKey() !== sponsor.publicKey()) tx.sign(sponsor);
    return sendAndWait(getRpc(), tx);
  });
}

const hasTimedOut = (error: unknown): boolean => (error as { response?: { status?: number } } | null)?.response?.status === 504;

function describeHorizonError(error: unknown): string {
  const data = (error as { response?: { data?: { extras?: { result_codes?: unknown }; detail?: string } } })?.response?.data;
  if (data?.extras?.result_codes) return JSON.stringify(data.extras.result_codes);
  if (data?.detail) return data.detail;
  return error instanceof Error ? error.message : String(error);
}
