// Los enlaces al explorador público donde cualquiera puede abrir un contrato o una transacción: stellar.expert en
// Stellar, el explorador de Solana con RUMBO_CHAIN=solana. Los usan el informe del evento, la página de verificación
// de los certificados y el servidor MCP.
import { getEnv } from "./env.ts";
import { isSolanaAddress, isSolanaSignature, solanaEnabled, solanaExplorerUrl } from "./solana/index.ts";

/** La red del servidor: la de Stellar como la nombra stellar.expert ("testnet" o "public"), o "solana". */
export type ReportNetwork = "testnet" | "public" | "solana";

/** La red del servidor como la nombra el explorador. */
export function reportNetwork(): ReportNetwork {
  if (solanaEnabled()) return "solana";
  const network = getEnv("STELLAR_NETWORK", "testnet").toLowerCase();
  return network === "testnet" ? "testnet" : "public";
}

/** Si el identificador es de Solana por su forma: una firma de transacción o una dirección en base58. */
export function isSolanaId(id: string): boolean {
  return isSolanaSignature(id) || isSolanaAddress(id);
}

/**
 * El enlace del explorador a un contrato (en Solana, el registro del tipo de credencial), a una transacción o a una cuenta.
 * Un identificador con forma de Solana va siempre al explorador de Solana, aunque el servidor ya corra en otra red.
 */
export function explorerUrl(network: ReportNetwork, kind: "contract" | "tx" | "account", id: string): string {
  if (network === "solana" || isSolanaId(id)) return solanaExplorerUrl(kind === "tx" ? "tx" : "address", id);
  return `https://stellar.expert/explorer/${network}/${kind}/${encodeURIComponent(id)}`;
}
