import { StrKey } from "@stellar/stellar-sdk";
import type { EventRecord, TicketType } from "./repo.ts";
import { isSolanaAddress, solanaEnabled } from "./solana/index.ts";
import { serverKeypair } from "./solana/red.ts";

export type EventChain = "stellar" | "solana";

/** Comprobación local para ofrecer la opción. Los programas son nativos; getSolanaPass verifica el génesis al operar. */
export function solanaConfigured(): boolean {
  if (globalThis.__rumboSolanaPass) return true;
  try {
    serverKeypair();
    return true;
  } catch {
    return false;
  }
}

/** Solo las direcciones reconocibles fijan la red; las pruebas también usan identificadores opacos. */
export function contractChain(id: string | null): EventChain | undefined {
  if (isSolanaAddress(id)) return "solana";
  return id && StrKey.isValidContract(id) ? "stellar" : undefined;
}

/** Leer bajo el turno de publicación, también al completar una credencial a demanda. */
export function publicationChain(event: EventRecord, types: readonly TicketType[], hasGate: boolean, requested?: EventChain): EventChain {
  let pinned = contractChain(event.contractId);
  for (const type of types) {
    const chain = contractChain(type.contractId);
    if (!chain) continue;
    if (pinned && pinned !== chain) throw new Error("El evento tiene contratos de distintas redes.");
    pinned = chain;
  }
  if (requested && pinned && requested !== pinned) throw new Error("El evento ya tiene contratos en otra red.");
  const chain = pinned ?? requested ?? (solanaEnabled() ? "solana" : "stellar");
  if (chain === "stellar" && solanaEnabled()) throw new Error("Este servidor solo admite Solana.");
  if (chain === "solana" && hasGate) throw new Error("La puerta de dos firmas requiere Stellar.");
  if (chain === "solana" && !solanaConfigured()) throw new Error("Solana no está configurada en este servidor.");
  return chain;
}
