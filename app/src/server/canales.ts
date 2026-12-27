// In English: the channel accounts. An account can be the source of one transaction per ledger, so the calls to the
// contracts go out through several accounts that take turns.
//
// Los canales: las cuentas por las que salen a la vez las llamadas a los contratos. En Stellar una cuenta es la fuente
// de una sola transacción por ledger (https://developers.stellar.org/docs/build/guides/transactions/channel-accounts):
// con una sola cuenta, ocho personas que se inscriben juntas hacen fila.
//
//   - Las llaves salen de la semilla de la patrocinadora y del número del canal. No hay ninguna que guardar.
//   - Cuántos son lo dice STELLAR_CHANNELS: ocho si no se dice nada. Con 0 o 1 no hay, y todo va por la patrocinadora.
//   - Un canal lleva una transacción por vez. En el proceso lo cuida su fila; entre instancias, su turno en la base
//     ("channel:<n>", compartido.ts). Se suelta cuando la transacción terminó o venció.
//   - Cada canal paga la comisión de lo que manda. Solo red de prueba: el XLM lo pone friendbot.
import { createHmac } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { BUSY, serialized, tryExclusive, type LeaseOptions } from "./compartido.ts";
import { getEnv } from "./env.ts";

const DEFAULT_CHANNELS = 8;
/** Más no ayuda: el margen que declara cada transacción (stellar.ts, leaveRoom) está pensado para esta cantidad. */
export const MAX_CHANNELS = 16;
/** Con menos que esto, un canal le pide XLM a friendbot. Mientras tanto se sigue usando. */
export const CHANNEL_LOW_XLM = 5_000;
/** Con menos que esto no se usa: podría no alcanzar para la comisión. */
export const CHANNEL_MIN_XLM = 10;
/** Cada cuánto, como mucho, se miran los saldos. */
const CHECK_MS = 60_000;
/** Lo más que se esperan los saldos: sin canales conocidos, la persona espera esa respuesta. */
const BALANCES_TIMEOUT_MS = 3_000;

/** Lo que contesta la patrocinadora cuando le toca el turno y ya hay un canal listo: no corrió nada, va por el canal. */
export const MOVED: unique symbol = Symbol("moved");

/** Cuántos canales usa este servidor. Cero: todo va por la patrocinadora. */
export function channelCount(): number {
  const count = Number(getEnv("STELLAR_CHANNELS", String(DEFAULT_CHANNELS)));
  if (!Number.isInteger(count) || count < 0) throw new Error(`STELLAR_CHANNELS=${getEnv("STELLAR_CHANNELS")}: tiene que ser un número entero, de 0 a ${MAX_CHANNELS}`);
  return count < 2 ? 0 : Math.min(count, MAX_CHANNELS);
}

/** La llave del canal `n` (desde 0) de esa patrocinadora. Siempre la misma. */
export function channelKey(sponsor: Keypair, n: number): Keypair {
  return Keypair.fromRawEd25519Seed(createHmac("sha256", sponsor.rawSecretKey()).update(`rumbo:channel:${n}`).digest());
}

/** Lo que los canales le piden a la red (las pruebas pasan una de mentira). */
export interface ChannelNetwork {
  /** El XLM de cada cuenta. Las que no existen no vienen. */
  balances(addresses: string[]): Promise<Map<string, number>>;
  /** Le pide XLM a friendbot. Si la cuenta no existe, la crea. */
  fund(address: string): Promise<unknown>;
}

interface Channel {
  name: string;
  key: Keypair;
  /** Existe y tiene para la comisión. */
  ready: boolean;
  funding: boolean;
  /** Cuántos trabajos de este proceso lo tienen o lo esperan. */
  waiting: number;
  tail: Promise<unknown>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class ChannelPool {
  private readonly channels: Channel[];
  private readonly network: ChannelNetwork;
  private readonly turn: LeaseOptions & { waitMs: number };
  private checkedAt = -Infinity;
  private checking: Promise<void> = Promise.resolve();

  constructor(sponsor: Keypair, count: number, network: ChannelNetwork, turn: LeaseOptions & { waitMs: number }) {
    this.channels = Array.from({ length: count }, (_, n) => ({ name: `channel:${n}`, key: channelKey(sponsor, n), ready: false, funding: false, waiting: 0, tail: Promise.resolve() }));
    this.network = network;
    this.turn = turn;
  }

  /**
   * Mira qué canales existen y cuánto les queda, una vez por minuto como mucho, y manda a fondear los que hagan falta
   * sin esperarlos. Nunca falla: si la red no contesta, se vuelve a mirar con el próximo pedido.
   */
  check(): Promise<void> {
    if (Date.now() - this.checkedAt >= CHECK_MS) {
      this.checkedAt = Date.now();
      this.checking = this.look().catch((error: unknown) => {
        this.checkedAt = -Infinity;
        console.warn(`[canales] No se pudieron mirar los canales: ${reason(error)}`);
      });
    }
    return this.checking;
  }

  /** Cuántos canales se pueden usar ahora: los que existen y tienen para la comisión. */
  get readyCount(): number {
    return this.channels.filter((c) => c.ready).length;
  }

  /**
   * Corre fn con un canal libre. Si no hay ninguno libre, espera al que tenga menos fila; si todavía no hay ninguno
   * listo, `otherwise` (la patrocinadora), que al tocarle el turno vuelve a mirar con `channelsReady`: así la primera
   * tanda de un servidor nuevo no hace toda la fila por una sola cuenta. Si fn falla, el error es solo de quien la pidió.
   */
  async run<T>(fn: (source: Keypair) => Promise<T>, otherwise: (channelsReady: () => boolean) => Promise<T | typeof MOVED>): Promise<T> {
    const checked = this.check();
    // Solo se espera la respuesta mientras no se conoce ningún canal: es una consulta, no el fondeo.
    if (!this.channels.some((c) => c.ready)) await checked;
    // Al azar, para que dos instancias no prueben siempre los mismos en el mismo orden.
    const ready = this.channels.filter((c) => c.ready).map((c) => ({ c, order: Math.random() })).sort((a, b) => a.order - b.order).map(({ c }) => c);
    for (const channel of ready) {
      if (channel.waiting > 0) continue;
      const result = await inLine(channel, () => tryExclusive(channel.name, () => fn(channel.key), this.turn));
      if (result !== BUSY) return result; // BUSY: lo tiene otra instancia
    }
    const [shortest] = ready.sort((a, b) => a.waiting - b.waiting);
    if (!shortest) {
      const result = await otherwise(() => {
        void this.check();
        return this.channels.some((c) => c.ready);
      });
      return result === MOVED ? this.run(fn, otherwise) : result;
    }
    return inLine(shortest, () => serialized(shortest.name, () => fn(shortest.key), this.turn));
  }

  private balances(addresses: string[]): Promise<Map<string, number>> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`el nodo no contestó en ${BALANCES_TIMEOUT_MS} ms`)), BALANCES_TIMEOUT_MS);
    });
    return Promise.race([this.network.balances(addresses), late]).finally(() => clearTimeout(timer));
  }

  private async look(): Promise<void> {
    const balances = await this.balances(this.channels.map((c) => c.key.publicKey()));
    for (const channel of this.channels) {
      const xlm = balances.get(channel.key.publicKey()) ?? 0;
      channel.ready = xlm >= CHANNEL_MIN_XLM;
      if (xlm < CHANNEL_LOW_XLM && !channel.funding) void this.fund(channel);
    }
  }

  private async fund(channel: Channel): Promise<void> {
    const address = channel.key.publicKey();
    channel.funding = true;
    try {
      await this.network.fund(address);
      // Friendbot contesta un momento antes de que el nodo se entere.
      for (let i = 0; i < 10 && !channel.ready; i++) {
        if (i > 0) await sleep(1000);
        channel.ready = ((await this.balances([address])).get(address) ?? 0) >= CHANNEL_MIN_XLM;
      }
    } catch (error) {
      console.warn(`[canales] No se pudo fondear el canal ${address}: ${reason(error)}`);
    } finally {
      channel.funding = false;
    }
  }
}

/** En la fila de ese canal: de a un trabajo por vez, en orden, aunque el anterior haya fallado. */
function inLine<T>(channel: Channel, work: () => Promise<T>): Promise<T> {
  channel.waiting++;
  const run = channel.tail.then(work).finally(() => {
    channel.waiting--;
  });
  channel.tail = run.catch(() => undefined);
  return run;
}
