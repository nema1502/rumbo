// In English: the calls to rumbo-badge, with the same helpers as rumbo-pass. The server pays for everything and decides nothing: who
// gets a badge is up to the contract, which asks the event's own.
//
// El contrato de las insignias de un evento (contracts/rumbo-badge), con los mismos helpers que rumbo-pass (src/server/stellar.ts).
// Crearlo va por la patrocinadora; lo demás, por las cuentas que se turnan (canales.ts). Quién firma cada cosa:
//
//   nadie                    claim. El contrato le pregunta al del evento si esa cuenta entró, y eso es todo.
//   la cuenta que entró      transfer, para llevársela a su billetera, o burn para borrarla.
import { createHash } from "node:crypto";
import { Address, Operation, StrKey, TransactionBuilder, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { poolNetwork } from "../pozo.ts";
import {
  ContractError,
  INCLUSION_FEE,
  NETWORK_PASSPHRASE,
  TX_TIMEOUT_SECONDS,
  getRpc,
  getSponsor,
  invoke,
  readContract,
  rumboPass,
  submitSponsored,
  withSponsorLock,
  type AuthSigner,
  type TxResult,
} from "../stellar.ts";

/** El SHA-256 de contracts/wasm/rumbo_badge.wasm. Una prueba lo compara con el archivo. */
export const BADGE_WASM = "7c1b143d640100218f61ff0946e37af5b9c15cec0496b0cc51ac4e6c1ebf4fae";

/** Los errores del contrato. Son parte de su interfaz y no se renumeran. */
export const BADGE_ERRORS = {
  301: "NotCheckedIn",
  302: "AlreadyGiven",
  303: "NoBadge",
  304: "NotYours",
  305: "AlreadyMoved",
  306: "NotForSale",
  307: "BaseTooLong",
} as const;
export type BadgeErrorName = (typeof BADGE_ERRORS)[keyof typeof BADGE_ERRORS];

export function badgeErrorOf(error: unknown): BadgeErrorName | null {
  if (!(error instanceof ContractError) || error.rawCode === null) return null;
  return BADGE_ERRORS[error.rawCode as keyof typeof BADGE_ERRORS] ?? null;
}

export interface Collection {
  /** El contrato del evento, que dice quién entró. */
  pass: string;
  /** Con qué nombre la muestra una billetera. Queda en la red para siempre. */
  name: string;
  /** Con qué empieza la dirección de cada ficha. */
  base: string;
}

/** Lo que el contrato sabe de una. */
export interface BadgeOnChain {
  attendee: string;
  /** Null si su dueña la borró. */
  owner: string | null;
  /** En ISO. */
  givenAt: string;
}

const address = (value: string) => new Address(value).toScVal();
const text = (value: string) => nativeToScVal(value, { type: "string" });
const u32 = (value: number) => nativeToScVal(value, { type: "u32" });

/** Los argumentos de cada función, en su orden. Una prueba los compara con la interfaz del WASM. */
export const badgeArgs = {
  constructor: ({ pass, name, base }: Collection) => [address(pass), text(name), text(base)],
  claim: (attendee: string) => [address(attendee)],
  transfer: (from: string, to: string, number: number) => [address(from), address(to), u32(number)],
  extendTtl: (numbers: number[]) => [xdr.ScVal.scvVec(numbers.map(u32))],
  burn: (from: string, number: number) => [address(from), u32(number)],
  badge: (number: number) => [u32(number)],
};

/** Renueva la colección y Badge(u32); no requiere la firma de cada titular. */
export async function extendBadgeTtl(contract: string, numbers: number[], send = invoke) {
  const result = await send(contract, "extend_ttl", badgeArgs.extendTtl(numbers));
  return { hash: result.hash, extended: Number(result.returnValue) };
}

/** Siempre la misma para un contrato de credenciales y este código. */
const saltOf = (pass: string): Buffer => createHash("sha256").update(`rumbo-badge:${BADGE_WASM}:${pass}`).digest();

/**
 * En qué dirección queda el contrato de las insignias de ese contrato de credenciales. Se sabe antes de crearlo: si se corta después de
 * mandar, la próxima vez se lo encuentra ahí en lugar de pagar otro.
 */
export function collectionAddress(pass: string, creator: string = getSponsor().publicKey()): string {
  const from = new xdr.ContractIdPreimageFromAddress({ address: new Address(creator).toScAddress(), salt: saltOf(pass) });
  const preimage = new xdr.HashIdPreimageContractId({ networkId: hash(Buffer.from(NETWORK_PASSPHRASE)), contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(from) });
  return StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(preimage).toXdr()));
}

/** Las funciones del contrato. Es un objeto para que las pruebas sin red lo reemplacen, como rumboPass. */
export const rumboBadge = {
  /** Si la red ya tiene anotada la entrada de esa cuenta. Preguntarlo no cuesta nada. */
  async entered(pass: string, attendee: string): Promise<boolean> {
    return (await rumboPass.status(pass, attendee)).checked_in;
  },
  /** Crea el contrato de las insignias de un evento desde el código que ya está subido, o encuentra el que ya creó. */
  async deploy(collection: Collection): Promise<string> {
    const contract = collectionAddress(collection.pass);
    const isThere = async () => (await poolNetwork.wasmHash(contract)) === BADGE_WASM;
    return withSponsorLock(async () => {
      if (await isThere()) return contract;
      const creator = getSponsor().publicKey();
      const tx = new TransactionBuilder(await getRpc().getAccount(creator), { fee: INCLUSION_FEE, networkPassphrase: NETWORK_PASSPHRASE })
        .addOperation(
          Operation.createCustomContract({
            address: new Address(creator),
            wasmHash: Buffer.from(BADGE_WASM, "hex"),
            constructorArgs: badgeArgs.constructor(collection),
            salt: saltOf(collection.pass),
          }),
        )
        .setTimeout(TX_TIMEOUT_SECONDS)
        .build();
      try {
        await submitSponsored(tx);
      } catch (error) {
        // Entró y se perdió la respuesta, u otra instancia lo creó recién
        if (await isThere().catch(() => false)) return contract;
        throw error;
      }
      return contract;
    });
  },
  /** Le da la suya a quien entró. Devuelve su número, que es el de la credencial. */
  async claim(contract: string, attendee: string): Promise<TxResult & { number: number }> {
    const result = await invoke(contract, "claim", badgeArgs.claim(attendee));
    return { ...result, number: Number(result.returnValue) };
  },
  /** Quien entró se la lleva a su billetera. */
  transfer(contract: string, from: AuthSigner, to: string, number: number): Promise<TxResult> {
    return invoke(contract, "transfer", badgeArgs.transfer(from.address, to, number), [from]);
  },
  /** La borra quien la tiene. El contrato conserva la entrada y deja la insignia sin dueña. */
  burn(contract: string, from: AuthSigner, number: number, beforeSend: () => Promise<void>, onFailed: () => Promise<void>): Promise<TxResult> {
    return invoke(contract, "burn", badgeArgs.burn(from.address, number), [from], { onSubmitted: beforeSend, onFailed });
  },
  /** Lo que dice la red de una insignia, o null si nunca se dio. */
  async badge(contract: string, number: number): Promise<BadgeOnChain | null> {
    try {
      const value = (await readContract(contract, "badge", badgeArgs.badge(number))) as { attendee: unknown; owner: unknown; given_at: unknown };
      if (!Object.hasOwn(value, "owner")) throw new Error("Insignia sin campo owner");
      return {
        attendee: String(value.attendee),
        owner: value.owner === null || value.owner === undefined ? null : String(value.owner),
        givenAt: new Date(Number(value.given_at) * 1000).toISOString(),
      };
    } catch (error) {
      if (badgeErrorOf(error) === "NoBadge") return null;
      throw error;
    }
  },
};

declare global {
  /** Una red de mentira para las pruebas y las capturas, como __rumboVoteChain. En producción se ignora. */
  var __rumboBadgeChain: typeof rumboBadge | undefined;
}

export const badgeChain = (): typeof rumboBadge => (process.env.NODE_ENV === "production" ? rumboBadge : (globalThis.__rumboBadgeChain ?? rumboBadge));
