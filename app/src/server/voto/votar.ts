// In English: takes a vote to the contract. The server only relays it: it cannot change it, and it does not know whose it is.
//
// Mandar un voto a la red. Lo que llega es el voto y su prueba, y nada más: quién lo manda no se pregunta, no se
// mira y no se guarda. Por eso acá:
//   - el pedido con cualquier dato de más se rechaza entero, aunque el dato sea inofensivo;
//   - el freno cuenta por votación, nunca por IP (ballotJunkVotes), y solo las pruebas falsas que llegaron a la red: lo
//     mal escrito, la raíz inventada y el voto repetido se contestan acá, sin costo, y no le quitan nada a nadie;
//   - la base no se escribe con un voto bueno: el resultado vive en el contrato;
//   - en el registro del servidor no va ningún detalle del voto, ni siquiera cuando algo falla.
// Los votos salen por los mismos canales que usan la puerta y las inscripciones (canales.ts), varios a la vez.
import type { VoteBody } from "../../lib/voto/tipos.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { ballotJunkVotes } from "../limites.ts";
import { transactionOutcome } from "../stellar.ts";
import { fieldNumber } from "./anotar.ts";
import { voteChain, voteErrorOf, type VoteErrorName } from "./contrato.ts";
import { forgetCopy, rejectedWithoutAsking, rememberUsed } from "./lectura.ts";
import type { Ballot } from "./tabla.ts";

export type VoteError = "already_voted" | "closed" | "too_few" | "invalid" | "stale_root" | "busy";
export type VoteResult = { ok: true; txHash: string; explorerUrl: string } | { ok: false; error: VoteError };

const ERRORS: Partial<Record<VoteErrorName, VoteError>> = {
  AlreadyVoted: "already_voted",
  Closed: "closed",
  TooFew: "too_few",
  UnknownRoot: "stale_root",
  NotCanonical: "invalid",
  UnknownOption: "invalid",
  InvalidProof: "invalid",
};

const hex = (value: unknown, bytes: number): value is string => typeof value === "string" && value.length === bytes * 2 && /^[0-9a-f]+$/i.test(value);
const onlyKeys = (value: object, keys: string[]): boolean => Object.keys(value).sort().join() === [...keys].sort().join();
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** El voto como lo pide el contrato, o null: exactamente estos campos y ninguno más. */
export function parseVote(raw: unknown): VoteBody | null {
  if (!isObject(raw) || !onlyKeys(raw, ["root", "nullifierHash", "choice", "proof"])) return null;
  const { choice, proof } = raw;
  const root = fieldNumber(raw.root);
  const nullifierHash = fieldNumber(raw.nullifierHash);
  if (root === null || nullifierHash === null || typeof choice !== "number" || !Number.isInteger(choice) || choice < 0 || choice > 0xffffffff) return null;
  if (!isObject(proof) || !onlyKeys(proof, ["a", "b", "c"])) return null;
  const { a, b, c } = proof;
  if (!hex(a, 96) || !hex(b, 192) || !hex(c, 96)) return null;
  return { root, nullifierHash, choice, proof: { a, b, c } };
}

export async function relayVote(ballot: Ballot, raw: unknown): Promise<VoteResult> {
  if (ballot.status === "closed") return { ok: false, error: "closed" };
  const vote = parseVote(raw);
  if (!vote || vote.choice >= ballot.options.length) return { ok: false, error: "invalid" };
  const { contractId } = ballot;
  try {
    const rejected = await rejectedWithoutAsking(ballot, vote);
    if (rejected) return { ok: false, error: rejected };
  } catch {
    // La red no contesta: tampoco va a tomar el voto.
    return { ok: false, error: "busy" };
  }
  const junk = ballotJunkVotes();
  if ((await junk.blockedFor(ballot.id)) > 0) return { ok: false, error: "busy" };

  const sent: { hash: string | null } = { hash: null };
  const done = (txHash: string): VoteResult => {
    forgetCopy(contractId);
    return { ok: true, txHash, explorerUrl: explorerUrl(reportNetwork(), "tx", txHash) };
  };
  try {
    // Primero se prueba sin mandar: lo que no vale se contesta acá y no le saca el turno a nadie.
    await voteChain().check(contractId, vote);
    return done((await voteChain().vote(contractId, vote, { onSubmitted: (hash) => void (sent.hash = hash) })).hash);
  } catch (error) {
    const known = voteErrorOf(error);
    const answer = known ? ERRORS[known] : undefined;
    if (answer === "invalid") await junk.note(ballot.id);
    if (answer === "already_voted") rememberUsed(contractId, vote.nullifierHash);
    if (answer) return { ok: false, error: answer };
    // Se mandó y la confirmación no llegó: puede haber entrado igual.
    if (sent.hash && (await transactionOutcome(sent.hash).catch(() => "missing")) === "success") return done(sent.hash);
    console.warn(`[votacion] Un voto de la votación ${ballot.id} no se pudo mandar: la red no lo tomó`);
    return { ok: false, error: "busy" };
  }
}
