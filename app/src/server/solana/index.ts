// Rumbo en Solana: la capa de cadena con programas nativos (System, Memo y SPL Token), sin programa propio.
//
// Cada tipo de credencial es una cuenta derivada del servidor ("el registro del tipo"). Cada credencial, cada
// entrada y cada canje es otra cuenta derivada con createAccountWithSeed: como una cuenta no se puede crear dos
// veces, el propio System Program es quien rechaza la segunda inscripción, la segunda entrada o el segundo canje.
// Cada transacción lleva un memo legible y, si la entrada es paga, el reparto entre quien organiza y la tesorería
// va en la misma transacción.
//
// ESTE ARCHIVO ES EL CONTRATO DE LA INTERFAZ. La implementación vive en esta carpeta (red.ts, pase.ts) y la app
// la usa solo a través de lo que se exporta acá.
import type { EventInfoOnChain, PassStatusOnChain, SubmitHooks, TxResult } from "../stellar.ts";
import { createSolanaPass } from "./pase.ts";

export { toSolanaAddress, toSolanaPublicKey } from "./pase.ts";
export { setSolanaConnection } from "./red.ts";

/** Lo que fija el registro de un tipo de credencial al crearse (va en el memo de su creación y no cambia). */
export interface SolanaTypeSpec {
  /** En USDC de prueba. 0 es gratis. */
  price: number;
  capacity: number;
  /** Cuántos canjes admite (la app pasa siempre 64). */
  benefits: number;
  /** La comisión de la tesorería, en puntos básicos (250 es 2,5 por ciento). */
  feeBps: number;
  /** La cuenta de quien organiza (G... o base58), o null: cobra la tesorería. */
  organizer: string | null;
}

export interface SolanaPass {
  /** Crea el registro del tipo de credencial y devuelve su dirección en base58. */
  deploy(spec: SolanaTypeSpec): Promise<string>;
  /** Inscripción gratis. La firma el servidor: la persona no necesita saldo ni firmar. Devuelve el número de credencial. */
  register(typeAddress: string, attendee: string, hooks?: SubmitHooks): Promise<TxResult & { number: number }>;
  /** Entrada paga: cobra en USDC de prueba y reparte en la misma transacción. Firma quien compra (su semilla de 32 bytes). */
  buy(typeAddress: string, buyer: string, buyerSeed: Uint8Array, hooks?: SubmitHooks): Promise<TxResult & { number: number }>;
  /** La entrada, una sola vez. Devuelve en qué lugar entró (el primero es 1). */
  checkIn(typeAddress: string, attendee: string, hooks?: SubmitHooks): Promise<TxResult & { arrival: number }>;
  /** Un canje, una sola vez por credencial y beneficio. Hay que haber entrado antes. */
  redeem(typeAddress: string, attendee: string, benefit: number, hooks?: SubmitHooks): Promise<TxResult>;
  status(typeAddress: string, who: string): Promise<PassStatusOnChain>;
  /** Quienes entraron, en orden de llegada, con la cuenta tal como la app la pasó al marcar la entrada. */
  attendees(typeAddress: string): Promise<string[]>;
  info(typeAddress: string): Promise<EventInfoOnChain>;
  /** Cómo terminó una transacción por su firma. */
  outcome(signature: string): Promise<"success" | "failed" | "missing">;
}

declare global {
  // Las pruebas ponen acá una capa de mentira, sin red (como __rumboProvisioner).
  // eslint-disable-next-line no-var
  var __rumboSolanaPass: SolanaPass | undefined;
}

/** Si este servidor corre sobre Solana (RUMBO_CHAIN=solana). */
export function solanaEnabled(): boolean {
  return (process.env.RUMBO_CHAIN ?? "").trim().toLowerCase() === "solana";
}

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]+$/;

/** Una dirección de Solana en base58 (32 bytes: de 32 a 44 letras). Un contrato de Stellar (C..., 56 letras) no lo es. */
export function isSolanaAddress(id: string | null | undefined): boolean {
  return typeof id === "string" && id.length >= 32 && id.length <= 44 && BASE58_RE.test(id);
}

/** Una firma de transacción de Solana en base58 (64 bytes: de 86 a 88 letras). Un hash de Stellar (64 hex) no lo es. */
export function isSolanaSignature(hash: string | null | undefined): boolean {
  return typeof hash === "string" && hash.length >= 86 && hash.length <= 88 && BASE58_RE.test(hash);
}

/** El enlace al explorador de Solana (devnet salvo que SOLANA_CLUSTER diga otra cosa). */
export function solanaExplorerUrl(kind: "address" | "tx", id: string): string {
  const cluster = (process.env.SOLANA_CLUSTER ?? "devnet").trim() || "devnet";
  const suffix = cluster === "mainnet-beta" ? "" : `?cluster=${encodeURIComponent(cluster)}`;
  return `https://explorer.solana.com/${kind}/${encodeURIComponent(id)}${suffix}`;
}

let realPass: SolanaPass | null = null;

/** La capa de Solana: la de las pruebas si hay una puesta, o la de verdad. */
export function getSolanaPass(): SolanaPass {
  if (globalThis.__rumboSolanaPass) return globalThis.__rumboSolanaPass;
  realPass ??= createSolanaPass();
  return realPass;
}
