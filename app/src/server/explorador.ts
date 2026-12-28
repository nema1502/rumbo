// Los enlaces al explorador público donde cualquiera puede abrir un contrato o una transacción: stellar.expert en
// Stellar, el explorador de Solana en Solana. Los usan el informe del evento, la página de verificación
// de los certificados y el servidor MCP.
import { getEnv } from "./env.ts";
import { contractChain } from "./red-evento.ts";
import { isSolanaAddress, isSolanaSignature, solanaEnabled, solanaExplorerUrl } from "./solana/index.ts";

/** La red del informe: la de Stellar como la nombra stellar.expert ("testnet" o "public"), o "solana". */
export type ReportNetwork = "testnet" | "public" | "solana";

/** La red del servidor como la nombra el explorador. */
export function reportNetwork(): ReportNetwork {
  return solanaEnabled() ? "solana" : stellarNetwork();
}

/** Los contratos del evento fijan la red. Sin dirección reconocible se conserva la del servidor. */
export function eventReportNetwork(contractIds: readonly (string | null)[]): ReportNetwork {
  for (const id of contractIds) {
    const chain = contractChain(id);
    if (chain) return chain === "solana" ? "solana" : stellarNetwork();
  }
  return reportNetwork();
}

function stellarNetwork(): "testnet" | "public" {
  const network = getEnv("STELLAR_NETWORK", "testnet").toLowerCase();
  return network === "testnet" ? "testnet" : "public";
}

/** Si el identificador es de Solana por su forma: una firma de transacción o una dirección en base58. */
export function isSolanaId(id: string): boolean {
  return isSolanaSignature(id) || isSolanaAddress(id);
}

/**
 * El enlace del explorador a un contrato (en Solana, el registro del tipo de credencial) o a una transacción. Un
 * identificador con forma de Solana va siempre al explorador de Solana, aunque el servidor ya corra en otra red.
 */
export function explorerUrl(network: ReportNetwork, kind: "contract" | "tx", id: string): string {
  const stellar = kind === "tx" ? /^[0-9a-f]{64}$/i.test(id) : /^C[A-Z2-7]{55}$/.test(id);
  if (network === "solana" && stellar) network = stellarNetwork();
  if (network === "solana" || isSolanaId(id)) return solanaExplorerUrl(kind === "tx" ? "tx" : "address", id);
  return `https://stellar.expert/explorer/${network}/${kind}/${encodeURIComponent(id)}`;
}
