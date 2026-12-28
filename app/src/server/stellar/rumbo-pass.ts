// El contrato de cada evento, rumbo-pass (contracts/rumbo-pass): inscribirse, comprar, entrar, canjear y leer cómo está.
// La dirección del tipo de credencial decide qué red atiende cada operación.
import { Address, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";
import { serialized } from "../compartido.ts";
import { getSolanaPass, isSolanaAddress, isSolanaSignature, solanaEnabled } from "../solana/index.ts";
import { SOLANA_SETTLE_MS, TX_TIMEOUT_SECONDS, trackIssuance, type SubmitHooks, type TxResult } from "./envio.ts";
import { SubmissionRejected } from "./errores.ts";
import { CONTRACT_FN, invoke, invokePresigned, keypairSigner, prepareExternalAuth, readContract, type AuthSigner, type PreparedAuth } from "./llamadas.ts";
import { getGate, getRpc } from "./red.ts";
import { SPONSOR_TURN } from "./turnos.ts";
import { getTestAsset } from "./usdc.ts";

/** Lo que devuelve status(who). */
export interface PassStatusOnChain {
  has_pass: boolean;
  number: number;
  checked_in: boolean;
  /** Los beneficios canjeados, en el orden en que se canjearon. */
  redeemed: number[];
}

/** Lo que devuelve info(). El precio está en la unidad mínima del activo (siete decimales en USDC). */
export interface EventInfoOnChain {
  organizer: string;
  treasury: string;
  gate: string;
  asset: string;
  price: bigint;
  fee_bps: number;
  capacity: number;
  benefits: number;
  issued: number;
  checked_in: number;
}

/** En Solana no hay cuenta propia que firme en su dispositivo: inscribe y cobra el servidor con la cuenta de prueba. */
const noOwnAccount = () => "En Solana no hay cuenta propia que firme en su dispositivo: la inscripción la firma el servidor" + (solanaEnabled() ? " (RUMBO_CHAIN=solana)." : ".");

const addressArg = (address: string): xdr.ScVal => new Address(address).toScVal();
const u32Arg = (value: number): xdr.ScVal => nativeToScVal(value, { type: "u32" });

/** La puerta firma aparte, aunque sea la misma patrocinadora: la fuente suele ser un canal. Si es ella, alcanza con el sobre. */
const gateSigners = (): AuthSigner[] => [keypairSigner(getGate())];

/**
 * Las funciones del contrato, con la firma que les corresponde. El primer argumento es siempre el
 * contrato del evento (el del tipo de entrada, o el del evento). Devuelven lo que devuelve el contrato.
 */
export const rumboPass = {
  /** Inscripción gratis. Firma la persona. Devuelve el número de pase. */
  async register(contractId: string, attendee: string, signer: AuthSigner, hooks?: SubmitHooks): Promise<TxResult & { number: number }> {
    // En Solana la inscripción gratis la firma solo el servidor: la persona no firma nada.
    // El número y el cupo se leen antes de mandar: entre instancias, un turno por tipo en la base.
    if (isSolanaAddress(contractId)) return serialized(`solana-type:${contractId}`, async () => (await getSolanaPass()).register(contractId, attendee, hooks), SPONSOR_TURN);
    const result = await trackIssuance((tracked) => invoke(contractId, CONTRACT_FN.register, [addressArg(attendee)], [signer], tracked), hooks);
    return { ...result, number: Number(result.returnValue) };
  },
  /** Entrada paga: cobra en USDC de prueba y reparte en la misma operación. Firma quien compra. Devuelve el número de pase. */
  async buy(contractId: string, buyer: string, signer: AuthSigner, hooks?: SubmitHooks): Promise<TxResult & { number: number }> {
    if (isSolanaAddress(contractId)) {
      const seed = signer.secretSeed;
      if (!seed) throw new SubmissionRejected(`En Solana la compra la firma quien compra: falta la semilla de la cuenta ${buyer}`, null);
      return serialized(`solana-type:${contractId}`, async () => (await getSolanaPass()).buy(contractId, buyer, seed, hooks), SPONSOR_TURN);
    }
    const result = await trackIssuance((tracked) => invoke(contractId, CONTRACT_FN.buy, [addressArg(buyer)], [signer], tracked), hooks);
    return { ...result, number: Number(result.returnValue) };
  },
  /**
   * register o buy de una cuenta propia, paso 1: lo que la persona tiene que autorizar en su dispositivo, sin
   * firmar. Si el contrato no lo va a aceptar (sin lugares, ya tiene pase, sin saldo), falla acá, como register.
   */
  prepare(contractId: string, fn: "register" | "buy", account: string): Promise<PreparedAuth> {
    if (isSolanaAddress(contractId)) return Promise.reject(new Error(noOwnAccount()));
    return prepareExternalAuth(contractId, CONTRACT_FN[fn], [addressArg(account)], account);
  },
  /** Paso 2: con la autorización ya firmada por la persona, el servidor arma, paga y manda. Devuelve el número de pase. */
  async submitSigned(contractId: string, fn: "register" | "buy", account: string, entry: xdr.SorobanAuthorizationEntry, hooks?: SubmitHooks): Promise<TxResult & { number: number }> {
    if (isSolanaAddress(contractId)) throw new Error(noOwnAccount());
    const result = await trackIssuance((tracked) => invokePresigned(contractId, CONTRACT_FN[fn], [addressArg(account)], [entry], tracked), hooks);
    return { ...result, number: Number(result.returnValue) };
  },
  /**
   * Si es seguro que esa inscripción, mandada a esa hora, no entró ni va a entrar. En Stellar lo asegura un nodo que ya vio
   * cerrar un ledger después de que venció: uno atrasado tampoco la conoce, y puede haber entrado. En Solana no hay cómo
   * saber hasta dónde vio el nodo, y se espera de sobra. Después hay que mirar si la cuenta tiene su credencial: el nodo se
   * olvida de las transacciones a los pocos días, y el contrato no.
   */
  async neverLanded(hash: string, sentAt: string): Promise<boolean> {
    const sent = Date.parse(sentAt);
    if (isSolanaSignature(hash)) return (await (await getSolanaPass()).outcome(hash)) !== "success" && Date.now() - sent > SOLANA_SETTLE_MS;
    const tx = await getRpc().getTransaction(hash);
    if (tx.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) return tx.status === rpc.Api.GetTransactionStatus.FAILED;
    return Number(tx.latestLedgerCloseTime) * 1000 > sent + TX_TIMEOUT_SECONDS * 1000;
  },
  /** La entrada, una sola vez. La marca la puerta. Devuelve en qué lugar entró (el primero es 1). */
  async checkIn(contractId: string, attendee: string, hooks: SubmitHooks = {}): Promise<TxResult & { arrival: number }> {
    if (isSolanaAddress(contractId)) return (await getSolanaPass()).checkIn(contractId, attendee, hooks);
    const result = await invoke(contractId, CONTRACT_FN.checkIn, [addressArg(attendee), addressArg(getGate().publicKey())], gateSigners(), hooks);
    return { ...result, arrival: Number(result.returnValue) };
  },
  /** Un canje, una sola vez por pase y beneficio. Firma la puerta. Hay que haber entrado antes. */
  redeem(contractId: string, attendee: string, benefit: number, hooks: SubmitHooks = {}): Promise<TxResult> {
    if (isSolanaAddress(contractId)) return getSolanaPass().then((pass) => pass.redeem(contractId, attendee, benefit, hooks));
    return invoke(contractId, CONTRACT_FN.redeem, [addressArg(attendee), u32Arg(benefit)], gateSigners(), hooks);
  },
  /**
   * Mantiene vivo el evento: la instancia, la lista de quienes entraron y el pase de cada cuenta de
   * `holders` quedan con 120 días de vida. No pide firma; la paga el servidor. Hace falta antes
   * de un evento que abrió la inscripción con más de 120 días de anticipación. Devuelve cuántos pases extendió.
   */
  async extendTtl(contractId: string, holders: string[]): Promise<TxResult & { extended: number }> {
    // En Solana las cuentas exentas de renta no vencen: no hay nada que extender.
    if (isSolanaAddress(contractId)) return { hash: "", ledger: 0, returnValue: 0, extended: 0 };
    const result = await invoke(contractId, CONTRACT_FN.extendTtl, [xdr.ScVal.scvVec(holders.map(addressArg))]);
    return { ...result, extended: Number(result.returnValue) };
  },
  async status(contractId: string, who: string): Promise<PassStatusOnChain> {
    if (isSolanaAddress(contractId)) return (await getSolanaPass()).status(contractId, who);
    const value = (await readContract(contractId, CONTRACT_FN.status, [addressArg(who)])) as Partial<PassStatusOnChain> | undefined;
    return {
      has_pass: Boolean(value?.has_pass),
      number: Number(value?.number ?? 0),
      checked_in: Boolean(value?.checked_in),
      redeemed: (value?.redeemed ?? []).map(Number),
    };
  },
  /** Quienes entraron, en orden de llegada: la lista que se sortea. */
  async attendees(contractId: string): Promise<string[]> {
    if (isSolanaAddress(contractId)) return (await getSolanaPass()).attendees(contractId);
    return ((await readContract(contractId, CONTRACT_FN.attendees)) ?? []) as string[];
  },
  async info(contractId: string): Promise<EventInfoOnChain> {
    if (isSolanaAddress(contractId)) return (await getSolanaPass()).info(contractId);
    const value = (await readContract(contractId, CONTRACT_FN.info)) as Record<string, unknown>;
    return {
      organizer: String(value.organizer),
      treasury: String(value.treasury),
      gate: String(value.gate),
      asset: String(value.asset),
      price: BigInt((value.price as bigint | number | string) ?? 0),
      fee_bps: Number(value.fee_bps ?? 0),
      capacity: Number(value.capacity ?? 0),
      benefits: Number(value.benefits ?? 0),
      issued: Number(value.issued ?? 0),
      checked_in: Number(value.checked_in ?? 0),
    };
  },
};

/** El activo con el que cobra cada contrato. No cambia nunca: se pregunta una vez por proceso. */
const contractAssets = new Map<string, string>();

/**
 * Si un contrato cobra con otro activo que el de este Rumbo: es el caso de un evento que se publicó antes de cambiar de
 * USDC. Ahí nadie puede comprar, porque las cuentas reciben el USDC de ahora. Lanza si la red no contesta.
 */
export async function chargesOtherAsset(contractId: string): Promise<boolean> {
  if (isSolanaAddress(contractId)) return false;
  let asset = contractAssets.get(contractId);
  if (!asset) {
    asset = (await rumboPass.info(contractId)).asset;
    contractAssets.set(contractId, asset);
  }
  return asset !== getTestAsset().contract;
}
