// Con qué cuenta sale cada transacción. Las de una misma cuenta comparten el número de secuencia, así que van de a una:
// las de la patrocinadora, en su turno (withSponsorLock); las llamadas a los contratos, por un canal libre (withSource).
// Qué es un canal está en ../canales.ts, y cómo se reparten los turnos entre instancias, en ../compartido.ts.
import type { Keypair } from "@stellar/stellar-sdk";
import { ChannelPool, MOVED, channelCount } from "../canales.ts";
import { serialized } from "../compartido.ts";
import { solanaEnabled } from "../solana/index.ts";
import { askFriendbot, xlmBalances } from "./cuentas.ts";
import { sleepMs } from "./envio.ts";
import { ExpiredTransaction, StaleSequence } from "./errores.ts";
import { getSponsor } from "./red.ts";

declare global {
  var __rumboSponsorQueue: Promise<unknown> | undefined;
  var __rumboChannels: { id: string; pool: ChannelPool } | undefined;
}

/**
 * El turno de la patrocinadora en la base, para cuando hay varias instancias (Postgres). Una transacción tarda
 * hasta un minuto en armarse, mandarse y confirmarse: el turno vence a los treinta segundos si nadie lo renueva,
 * se renueva cada diez y quien espera se rinde a los dos minutos (el escáner lo deja para el próximo intento).
 */
export const SPONSOR_TURN = { ttlMs: 30_000, renewMs: 10_000, waitMs: 120_000 };
/**
 * El de cada canal dura más que una transacción (TX_TIMEOUT_SECONDS) y lo que pasa entre dos renovaciones: si una
 * instancia se cae justo después de mandar, otra no toma ese canal mientras la transacción todavía puede entrar.
 */
export const CHANNEL_TURN = { ttlMs: 75_000, renewMs: 10_000, waitMs: 120_000 };

/** Lo que se espera antes de volver a leer la cuenta: un ledger cierra cada cinco segundos, y los nodos se ponen al día enseguida. */
const SEQUENCE_DELAYS_MS: readonly number[] = [1000, 3000, 5000];

/**
 * Corre `send` de nuevo mientras el número de secuencia sea viejo, y una vez más si la transacción venció sin entrar. Cada vez lee la
 * cuenta, arma otra y la manda. Lo que venció ya esperó un minuto entero: insistir más dejaría a la persona mirando la pantalla.
 */
export async function withFreshSequence<T>(send: () => Promise<T>, sleep: (ms: number) => Promise<void> = sleepMs): Promise<T> {
  let hasExpired = false;
  for (let stale = 0; ; ) {
    try {
      return await send();
    } catch (error) {
      if (error instanceof ExpiredTransaction && !hasExpired) hasExpired = true;
      else if (error instanceof StaleSequence && stale < SEQUENCE_DELAYS_MS.length) await sleep(SEQUENCE_DELAYS_MS[stale++]!);
      else throw error;
    }
  }
}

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
