// Mandar una transacción ya firmada y esperar hasta saber cómo terminó (sendAndWait), aunque el nodo esté ocupado o se
// corte la conexión. Y, si igual no se supo, cómo se averigua después con su hash (transactionOutcome).
import { rpc, scValToNative, type Transaction } from "@stellar/stellar-sdk";
import { LeaseLost } from "../compartido.ts";
import { getSolanaPass, isSolanaSignature } from "../solana/index.ts";
import {
  ContractError,
  ExpiredTransaction,
  OutdatedSimulation,
  StaleSequence,
  SubmissionRejected,
  contractCodeOf,
  describeEvents,
  isContractError,
  parseContractCode,
} from "./errores.ts";
import { getRpc, sawLedger } from "./red.ts";

export interface TxResult {
  hash: string;
  ledger: number;
  /** Lo que devolvió la función del contrato, ya convertido (scValToNative). */
  returnValue: unknown;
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
  /** Este intento no tuvo efecto: rechazo, vencimiento comprobado o FAILED en la red. Nunca ante un corte incierto. */
  onFailed?: () => Promise<void>;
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

export const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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
 * Si venció, lanza ExpiredTransaction cuando el nodo asegura que no entró, y un error sin código cuando no se sabe.
 * Con `alreadySent`, otro ya la mandó y no supo cómo terminó: no la manda de nuevo, solo lo averigua.
 */
export async function sendAndWait(
  server: TxSender,
  built: Transaction,
  hooks: SubmitHooks = {},
  options: { delaysMs?: readonly number[]; sleep?: (ms: number) => Promise<void>; alreadySent?: boolean } = {},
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
  let sent = options.alreadySent ? null : await send();
  for (const delay of options.alreadySent ? [] : delays) {
    if (sent && sent.status !== "TRY_AGAIN_LATER") break;
    if (cut !== null && expiresMs > 0 && Date.now() >= expiresMs) break;
    await sleep(delay);
    sent = await send();
  }
  if (cut === null && sent?.status === "TRY_AGAIN_LATER") {
    await hooks.onRejected?.();
    if (hooks.onFailed) await hooks.onFailed();
    throw new SubmissionRejected("La red está ocupada y no tomó la transacción: reintentá más tarde", null);
  }
  if (cut === null && sent?.status === "ERROR") {
    if (hooks.onFailed) await hooks.onFailed();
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
  if (final === "expired") {
    if (hooks.onFailed) await hooks.onFailed();
    throw new ExpiredTransaction(`La transacción ${hash} no se confirmó y ya venció: no entró`, null);
  }
  if (typeof final === "string") {
    throw new ContractError(`La transacción ${hash} no se confirmó a tiempo`, null, cut === null ? null : cut instanceof Error ? cut.message : String(cut));
  }
  sawLedger(final.ledger);
  if (final.status === rpc.Api.GetTransactionStatus.SUCCESS) {
    return { hash, ledger: final.ledger, returnValue: final.returnValue ? scValToNative(final.returnValue) : undefined };
  }
  if (final.status === rpc.Api.GetTransactionStatus.FAILED && hooks.onFailed) await hooks.onFailed();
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
