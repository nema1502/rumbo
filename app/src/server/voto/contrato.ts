// El contrato de una votación (contracts/rumbo-vote), con los mismos helpers que rumbo-pass (src/server/stellar.ts):
// el servidor arma, paga y manda todo. Crear la votación va por la patrocinadora; lo demás, por los canales (canales.ts).
//
//   enroll   lo firma la persona: es público que se anotó, y el contrato comprueba que entró al evento.
//   vote     no lo firma nadie: lleva una prueba de que quien vota está en la lista, sin decir quién es. Como la
//            manda y la paga un canal del servidor, elegido al azar, la cuenta de la que sale no dice nada de quien vota.
//   close    lo firma la administradora, que es la patrocinadora.
import { Address, Operation, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import {
  ContractError,
  INCLUSION_FEE,
  NETWORK_PASSPHRASE,
  TX_TIMEOUT_SECONDS,
  getRpc,
  getSponsor,
  invoke,
  invokePresigned,
  keypairSigner,
  prepareExternalAuth,
  readContract,
  submitSponsored,
  withSponsorLock,
  type AuthSigner,
  type PreparedAuth,
  type SubmitHooks,
  type TxResult,
} from "../stellar.ts";
import type { VoteBody } from "../../lib/voto/tipos.ts";
import { describeForLog } from "../log.ts";
import { voteWasmHash } from "./despliegue.ts";

/** Los errores del contrato de la votación. Son parte de su interfaz y no se renumeran. */
export const VOTE_ERRORS = {
  1: "NotCheckedIn",
  2: "AlreadyEnrolled",
  3: "TreeFull",
  4: "NotCanonical",
  5: "UnknownRoot",
  6: "AlreadyVoted",
  7: "UnknownOption",
  8: "InvalidProof",
  9: "Closed",
  10: "TooFew",
  11: "UnknownPass",
  12: "BadConfig",
} as const;
export type VoteErrorName = (typeof VOTE_ERRORS)[keyof typeof VOTE_ERRORS];

/**
 * Qué dijo el contrato de la votación. ContractError trae el número tal cual; el nombre que le pone es el de
 * rumbo-pass, que usa los mismos números para otras cosas, así que acá no se mira. Un punto de la prueba que no está
 * en la curva no llega a ser un error del contrato: la red corta antes, con un error de criptografía. Si lo que se pasa
 * del campo es la segunda coordenada de `a`, lo que se corta es la cuenta del propio contrato, con uno de WasmVm.
 */
export function voteErrorOf(error: unknown): VoteErrorName | null {
  if (!(error instanceof ContractError)) return null;
  if (error.code !== null) return VOTE_ERRORS[error.code as keyof typeof VOTE_ERRORS] ?? null;
  return /Error\((Crypto,|WasmVm, InvalidAction\))/.test(`${error.message} ${error.detail ?? ""}`) ? "InvalidProof" : null;
}

/** El error, para el registro. El cliente de la red a veces lanza el objeto que contestó el nodo, que no es un Error. */
export function explain(error: unknown): string {
  return describeForLog((error as { message?: unknown } | null)?.message ?? error);
}

/** Lo que devuelve info(), con los números grandes en texto decimal. */
export interface BallotOnChain {
  enrolled: number;
  votes: number;
  closed: boolean;
  tally: number[];
  pollId: string;
  root: string;
}

export interface BallotSpec {
  /** Los contratos de las credenciales del evento: quién entró lo dice cualquiera de ellos. */
  passes: string[];
  options: number;
  minEnrolled: number;
  /** La cuenta que la puede cerrar. Si no se dice, la que paga: la patrocinadora de este servidor. */
  admin?: string;
}

/** El orden del campo escalar de BLS12-381: todo número de la votación es menor. */
export const FIELD_ORDER = 0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n;

const address = (value: string) => new Address(value).toScVal();
const u32 = (value: number) => nativeToScVal(value, { type: "u32" });
const u256 = (value: string) => nativeToScVal(BigInt(value), { type: "u256" });
const bytes = (hex: string) => xdr.ScVal.scvBytes(Buffer.from(hex, "hex"));

const enrollArgs = (pass: string, attendee: string, commitment: string) => [address(pass), address(attendee), u256(commitment)];

/** Los argumentos de vote. Un struct del contrato es un mapa con las claves en orden. */
export function voteArgs(vote: VoteBody): xdr.ScVal[] {
  const { a, b, c } = vote.proof;
  const proof = Object.entries({ a, b, c }).map(([key, hex]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val: bytes(hex) }));
  return [u256(vote.root), u256(vote.nullifierHash), u32(vote.choice), xdr.ScVal.scvMap(proof)];
}

/**
 * La autorización que tiene que haber firmado el dispositivo: anotar a esa cuenta, con ese compromiso, en esa
 * votación. Se arma de nuevo acá, con las credenciales de la que vino, para compararlas (checkSignedAuthEntry): así
 * no hace falta guardar ningún pedido de firma. Que no se use dos veces lo cuida la red.
 */
export function expectedEnrollEntry(signedXdr: string, contractId: string, pass: string, attendee: string, commitment: string): string | null {
  try {
    const { credentials } = xdr.SorobanAuthorizationEntry.fromXdr(signedXdr, "base64");
    const call = new xdr.InvokeContractArgs({ contractAddress: new Address(contractId).toScAddress(), functionName: "enroll", args: enrollArgs(pass, attendee, commitment) });
    const rootInvocation = new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call), subInvocations: [] });
    return new xdr.SorobanAuthorizationEntry({ credentials, rootInvocation }).toXdr("base64");
  } catch {
    return null;
  }
}

/** Las funciones del contrato. Es un objeto para que las pruebas sin red lo reemplacen, como rumboPass. */
export const rumboVote = {
  /** Crea el contrato de una votación desde el WASM ya subido. */
  async deploy(spec: BallotSpec): Promise<{ contractId: string; hash: string }> {
    const wasmHash = voteWasmHash();
    if (!wasmHash) throw new Error("Falta el despliegue del contrato de las votaciones (contracts/rumbo-vote/deploy/testnet.json).");
    return withSponsorLock(async () => {
      const payer = getSponsor().publicKey();
      const account = await getRpc().getAccount(payer);
      const tx = new TransactionBuilder(account, { fee: INCLUSION_FEE, networkPassphrase: NETWORK_PASSPHRASE })
        .addOperation(
          Operation.createCustomContract({
            address: new Address(payer),
            wasmHash: Buffer.from(wasmHash, "hex"),
            constructorArgs: [address(spec.admin ?? payer), xdr.ScVal.scvVec(spec.passes.map(address)), u32(spec.options), u32(spec.minEnrolled)],
            salt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))),
          }),
        )
        .setTimeout(TX_TIMEOUT_SECONDS)
        .build();
      const result = await submitSponsored(tx);
      if (typeof result.returnValue !== "string") throw new Error("La red no devolvió el id del contrato nuevo.");
      return { contractId: result.returnValue, hash: result.hash };
    });
  },
  /** Anota a la persona. La firma `signer`, con su cuenta. Devuelve su lugar en la lista (desde 0). */
  async enroll(contractId: string, pass: string, attendee: string, commitment: string, signer: AuthSigner): Promise<{ index: number }> {
    return { index: Number((await invoke(contractId, "enroll", enrollArgs(pass, attendee, commitment), [signer])).returnValue) };
  },
  /** Anotar a una cuenta propia, paso 1: lo que la persona tiene que firmar en su dispositivo. */
  prepareEnroll(contractId: string, pass: string, attendee: string, commitment: string): Promise<PreparedAuth> {
    return prepareExternalAuth(contractId, "enroll", enrollArgs(pass, attendee, commitment), attendee);
  },
  /** Paso 2: con la autorización ya firmada. */
  async submitEnroll(contractId: string, pass: string, attendee: string, commitment: string, entry: xdr.SorobanAuthorizationEntry): Promise<{ index: number }> {
    return { index: Number((await invokePresigned(contractId, "enroll", enrollArgs(pass, attendee, commitment), [entry])).returnValue) };
  },
  /** Prueba el voto contra la red sin mandarlo. Si no va a entrar, lanza el motivo. No ocupa ningún canal. */
  async check(contractId: string, vote: VoteBody): Promise<void> {
    await readContract(contractId, "vote", voteArgs(vote));
  },
  vote(contractId: string, vote: VoteBody, hooks: SubmitHooks = {}): Promise<TxResult> {
    return invoke(contractId, "vote", voteArgs(vote), [], hooks);
  },
  close(contractId: string): Promise<TxResult> {
    return invoke(contractId, "close", [], [keypairSigner(getSponsor())]);
  },
  async info(contractId: string): Promise<BallotOnChain> {
    const value = (await readContract(contractId, "info")) as Record<string, unknown>;
    return {
      enrolled: Number(value.enrolled),
      votes: Number(value.votes),
      closed: Boolean(value.closed),
      tally: (value.tally as unknown[]).map(Number),
      pollId: String(value.poll_id),
      root: String(value.root),
    };
  },
  /** El lugar de esa cuenta en la lista, o null si no se anotó. */
  async enrollment(contractId: string, attendee: string): Promise<number | null> {
    const index = await readContract(contractId, "enrollment", [address(attendee)]);
    return index === null || index === undefined ? null : Number(index);
  },
  /** Los compromisos guardados en la cadena, en orden, desde `from`. */
  async leaves(contractId: string, from: number, count: number): Promise<string[]> {
    return ((await readContract(contractId, "leaves", [u32(from), u32(count)])) as unknown[]).map(String);
  },
};
export type VoteChain = typeof rumboVote;

declare global {
  /** Una red de mentira para las capturas y las pruebas con un servidor adentro, como __rumboKitChain. En producción se ignora. */
  var __rumboVoteChain: VoteChain | undefined;
}

export function voteChain(): VoteChain {
  return process.env.NODE_ENV === "production" ? rumboVote : (globalThis.__rumboVoteChain ?? rumboVote);
}
