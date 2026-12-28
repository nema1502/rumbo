// La conexión con la red de prueba: el nodo (RPC) y Horizon, uno de cada uno por proceso, y las dos llaves que guarda el
// servidor: la de la patrocinadora, de la que salen las de los canales, y la de la puerta.
import { Horizon, Keypair, Networks, rpc } from "@stellar/stellar-sdk";
import { askWhileBusy } from "../../lib/nodo-ocupado.ts";
import { assertTestnet, getEnv, horizonUrl, requireEnv, rpcUrl } from "../env.ts";

export const NETWORK_PASSPHRASE = Networks.TESTNET;

/**
 * Lo más que se ofrece por entrar a un ledger, en stroops: 0,1 XLM. Con la red llena entran primero las que más ofrecen, y las demás
 * vencen afuera. El 27-dic-2026 cada ledger de la red de prueba llegaba a su tope de bytes escritos, la mitad de lo que entraba
 * ofrecía de 100.000 para arriba, y con 10.000 quedaban afuera siete de veinte. No es lo que se paga: todas las de ese ledger pagan lo
 * que ofreció la más baja que entró. https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering#inclusion-fee
 */
export const INCLUSION_FEE = "1000000";

declare global {
  var __rumboRpc: rpc.Server | undefined;
  var __rumboHorizon: Horizon.Server | undefined;
  var __rumboLedger: number | undefined;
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

/**
 * El último ledger donde este proceso vio entrar algo. El nodo público son varios detrás de una sola dirección, y no van todos a la par:
 * el que contesta puede venir uno o dos ledgers atrás de lo que otro ya confirmó.
 */
export const sawLedger = (ledger: number): void => {
  if (ledger > (globalThis.__rumboLedger ?? 0)) globalThis.__rumboLedger = ledger;
};
/** Si lo contestó un nodo que todavía no llegó hasta ahí. Su "no" no vale: quizás no conoce lo que se hizo recién. */
export const isBehind = (latestLedger: number): boolean => latestLedger < (globalThis.__rumboLedger ?? 0);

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
