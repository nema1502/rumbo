// Los pedidos de la votación desde el navegador. Dos caminos que no se tocan: anotarse va con la credencial de la
// persona; leer la votación y votar van sin nada que diga quién es (sin cookies, sin la página de origen, sin la
// credencial ni el correo).
//
// Al servidor no se le cree ni la lista ni la respuesta. La lista con la que se arma el voto se lee en la red (nodo.ts):
// con una inventada, donde una sola persona fuera de verdad, el servidor sabría de quién es el voto que recibe. Y un
// voto cuenta recién cuando se lo ve en la red, porque ahí se borra lo único con lo que se puede mandar de nuevo.
import { timeLimit } from "./archivos.ts";
import { MIX_PEOPLE } from "./mezcla.ts";
import { NodeError, chainBallot, chainHasVote, chainLeaves, type ChainBallot } from "./nodo.ts";
import { hash2 } from "./poseidon.ts";
import { commitmentOf } from "./secretos.ts";
import type { BallotView, ProofProblem, ProofRequest, ProofStep, VoteBody, VoterSecrets } from "./tipos.ts";

export type EnrollProblem = "not_checked_in" | "pending" | "closed" | "full" | "other_device" | "signature_invalid" | "busy" | "blocked" | "general";
/** Con la cuenta propia (Google o el correo) vuelve lo que su cuenta tiene que autorizar, y se repite el pedido con eso. */
export type EnrollResult = { ok: true } | { ok: false; problem: EnrollProblem } | { ok: false; problem: "sign_required"; authEntry: string; validUntilLedger: number };
/**
 * Antes de mandar nada: "not_sent" (falló), "node" (la red no contesta) y "mismatch" (el servidor dice otra cosa que la
 * red). Después de mandarlo (isUncertain): "unconfirmed" (el servidor dice que está y en la red no aparece),
 * "unchecked" (la red no contesta), "invalid", "busy" y "general".
 */
export type VoteProblem = "closed" | "too_few" | "not_in_list" | "download" | "not_sent" | "node" | "mismatch" | "unconfirmed" | "unchecked" | "invalid" | "busy" | "general";
/** "already": la red ya tenía un voto de este navegador. Solo quien llama sabe si era este mismo. */
export type VoteResult = "ok" | "already" | VoteProblem;
export type VoteStep = ProofStep | "sending" | "confirming";
type Fetch = typeof fetch;

const UNCERTAIN: VoteResult[] = ["unconfirmed", "unchecked", "invalid", "busy", "general"];
/**
 * El voto salió de este celular y en la red no aparece: solo se puede mandar de nuevo el mismo. Vale también si el
 * servidor dijo que no servía: quien lo tiene lo podría mandar después.
 */
export const isUncertain = (result: VoteResult): boolean => UNCERTAIN.includes(result);

const ANONYMOUS: RequestInit = { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" };
const TRIES = 4;
const RESENDS = 4;
/** La entrada recién leída en la puerta tarda unos segundos en llegar a la red: anotarse la espera. */
const ENTRY_TRIES = 6;
const ENTRY_WAIT_MS = 2_500;
/** Con la fila llena, anotarse se intenta solo unas veces más antes de avisar. */
const BUSY_TRIES = 3;
/** Entre armar el voto y mandarlo se espera un poco, al azar: que la hora no diga quién tocó el botón recién. */
const SEND_JITTER_MS = 5_000;
/** Cuántas veces se busca el voto en la red, y cada cuánto: el nodo que contesta puede ir unos segundos atrás. */
const CONFIRM_TRIES = 5;
const CONFIRM_WAIT_MS = 1_500;
/** Lo que se lee tarda poco: si no llega en esto, la señal está colgada. */
const READ_MAX_MS = 20_000;

const ballotUrl = (id: string) => `/api/votacion/${encodeURIComponent(id)}`;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Lo público de una votación. null si no existe. */
export async function fetchBallot(id: string, fetchImpl: Fetch = fetch): Promise<BallotView | null> {
  const response = await fetchImpl(ballotUrl(id), { ...ANONYMOUS, signal: timeLimit(READ_MAX_MS) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as BallotView;
}

/** La lista pública de quienes se anotaron, entera y en orden, y la raíz que le corresponde. */
export async function fetchList(id: string, fetchImpl: Fetch = fetch): Promise<{ leaves: string[]; root: string }> {
  const response = await fetchImpl(`${ballotUrl(id)}/hojas`, { ...ANONYMOUS, signal: timeLimit(READ_MAX_MS) });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as { leaves: string[]; root: string };
}

/**
 * Cuántas personas se anotaron después de quien tiene estos secretos, o null si no está en la lista. Se busca acá: al
 * servidor no se le pregunta por uno. Mientras falte gente alcanza con lo que dice el servidor; cuando dice que ya hay
 * bastante para mezclar el voto se cuenta en la red, porque votar antes de tiempo lo delata.
 */
export async function peopleAfter(id: string, contractId: string, secrets: VoterSecrets, fetchImpl: Fetch = fetch): Promise<number | null> {
  const commitment = commitmentOf(secrets);
  const after = (leaves: string[]) => (leaves.includes(commitment) ? leaves.length - 1 - leaves.indexOf(commitment) : null);
  const said = after((await fetchList(id, fetchImpl)).leaves);
  if (said === null || said < MIX_PEOPLE) return said;
  try {
    const { enrolled } = await chainBallot(contractId, fetchImpl);
    return after(await chainLeaves(contractId, enrolled, fetchImpl)) ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Qué pasó en la red con el voto de estos secretos: "counted" si está, "closed" si la votación cerró sin él (ya no va
 * a entrar nunca) y "open" si todavía puede entrar. Lanza NodeError si la red no contesta: entonces no se borra nada.
 */
export async function voteOnChain(contractId: string, secrets: VoterSecrets, fetchImpl: Fetch = fetch): Promise<{ state: "counted" | "closed" | "open"; chain: ChainBallot }> {
  const chain = await chainBallot(contractId, fetchImpl);
  const { counted, ledger } = await chainHasVote(contractId, String(hash2(BigInt(secrets.nullifier), BigInt(chain.pollId))), fetchImpl);
  if (counted) return { state: "counted", chain };
  // Contestan varios nodos: si el segundo iba atrás del que la vio cerrada, el último voto podría faltarle.
  if (chain.closed && ledger < chain.ledger) throw new NodeError("los nodos no están al día");
  return { state: chain.closed ? "closed" : "open", chain };
}

interface EnrollRequest {
  passId: string;
  accessKey: string;
  ballotId: string;
  secrets: VoterSecrets;
  /** Solo en el segundo paso de la cuenta propia. */
  signedAuthEntry?: string;
}

/** Anota a la persona de esta credencial. Quien toca el botón apenas entra, o cuando lo tocan todos, no ve un error: se espera. */
export async function enroll(request: EnrollRequest, fetchImpl: Fetch = fetch, wait: (ms: number) => Promise<void> = pause): Promise<EnrollResult> {
  for (let i = 1; ; i++) {
    const result = await enrollOnce(request, fetchImpl);
    const tries = result.ok ? 0 : result.problem === "pending" ? ENTRY_TRIES : result.problem === "busy" ? BUSY_TRIES : 0;
    if (i >= tries) return result;
    await wait(ENTRY_WAIT_MS + (tries === BUSY_TRIES ? Math.random() * ENTRY_WAIT_MS : 0));
  }
}

/** Un pedido de anotarse. De los secretos solo viaja el compromiso. */
async function enrollOnce({ passId, accessKey, ballotId, secrets, signedAuthEntry }: EnrollRequest, fetchImpl: Fetch): Promise<EnrollResult> {
  const failed = (problem: EnrollProblem): EnrollResult => ({ ok: false, problem });
  try {
    const response = await fetchImpl(`/api/pase/${encodeURIComponent(passId)}/votacion?k=${encodeURIComponent(accessKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ballotId, commitment: commitmentOf(secrets), signedAuthEntry }),
      cache: "no-store",
    });
    if (response.ok) return { ok: true };
    const data = (await response.json().catch(() => ({}))) as { error?: string; pending?: boolean; authEntry?: string; validUntilLedger?: number };
    switch (data.error) {
      case "sign_required":
        return data.authEntry && data.validUntilLedger ? { ok: false, problem: "sign_required", authEntry: data.authEntry, validUntilLedger: data.validUntilLedger } : failed("general");
      case "not_checked_in":
        return failed(data.pending ? "pending" : "not_checked_in");
      // El servidor ya miró si era este mismo compromiso (un pedido anterior que llegó sin que volviera la respuesta).
      case "already_enrolled":
        return failed("other_device");
      case "closed":
      case "full":
      case "signature_invalid":
      case "busy":
      case "blocked":
        return failed(data.error);
      default:
        return failed("general");
    }
  } catch {
    return failed("general");
  }
}

export interface CastVoteOptions {
  ballotId: string;
  /** El contrato guardado al anotarse. El que diga el servidor ahora tiene que ser el mismo. */
  contractId: string;
  secrets: VoterSecrets;
  choice: number;
  onStep: (step: VoteStep) => void;
  /** Arma la prueba en otro hilo (correrPrueba). Rechaza con { problem }. */
  prove: (request: ProofRequest, onStep: (step: ProofStep) => void) => Promise<VoteBody>;
  fetchImpl?: Fetch;
  wait?: (ms: number) => Promise<void>;
}

/** Manda el voto ya armado. Si hay fila, espera un rato y manda el mismo. */
async function sendVote(ballotId: string, vote: VoteBody, fetchImpl: Fetch, wait: (ms: number) => Promise<void>): Promise<"stale_root" | VoteResult> {
  // Campo por campo: lo que no está acá no sale del navegador.
  const { root, nullifierHash, choice, proof } = vote;
  const body = JSON.stringify({ root, nullifierHash, choice, proof: { a: proof.a, b: proof.b, c: proof.c } });
  for (let i = 0; ; i++) {
    const response = await fetchImpl(`${ballotUrl(ballotId)}/votar`, { ...ANONYMOUS, method: "POST", headers: { "content-type": "application/json" }, body });
    // La respuesta trae el enlace a este voto en el registro público. No se muestra ni se guarda: diría qué votó.
    if (response.ok) return "ok";
    const { error } = (await response.json().catch(() => ({}))) as { error?: string };
    if (error === "already_voted") return "already";
    if (error === "stale_root" || error === "closed" || error === "too_few" || error === "invalid") return error;
    if (error !== "busy" && response.status !== 429 && response.status !== 503) return "general";
    if (i + 1 >= RESENDS) return "busy";
    // Con algo de azar, para que quienes esperan no vuelvan todos juntos.
    await wait(1500 * (i + 1) + Math.random() * 1500);
  }
}

/** Si lo que dice el servidor no puede ser cierto con lo que hay en la red. */
function differs(contractId: string, chain: ChainBallot, leaves: string[], ballot: BallotView | null, list: { leaves: string[]; root: string }): boolean {
  if (!ballot || ballot.contractId !== contractId || ballot.pollId !== chain.pollId || ballot.minEnrolled !== chain.minEnrolled) return true;
  if (ballot.status === "closed" && !chain.closed) return true;
  // El servidor puede ir unos segundos atrás, y faltarle quien se anotó recién. Sobrarle gente, o traer a otra, no.
  if (list.leaves.length > leaves.length || list.leaves.some((leaf, i) => leaf !== leaves[i])) return true;
  return list.leaves.length === leaves.length && list.root !== chain.root;
}

/** Busca el voto en la red unas veces. Lanza NodeError si no contestó ninguna. */
async function confirmVote(contractId: string, secrets: VoterSecrets, fetchImpl: Fetch, wait: (ms: number) => Promise<void>): Promise<"counted" | "closed" | "open"> {
  let seen: "closed" | "open" | null = null;
  for (let i = 0; i < CONFIRM_TRIES; i++) {
    if (i > 0) await wait(CONFIRM_WAIT_MS);
    const state = await voteOnChain(contractId, secrets, fetchImpl).then((r) => r.state, () => null);
    if (state === "counted" || state === "closed") return state;
    seen ??= state;
  }
  if (seen === null) throw new NodeError("el nodo no contestó");
  return seen;
}

/** Vota: lee la lista entera en la red, arma la prueba en este celular, manda el voto sin nada que diga quién es y lo busca en la red. */
export async function castVote({ ballotId, contractId, secrets, choice, onStep, prove, fetchImpl = fetch, wait = pause }: CastVoteOptions): Promise<VoteResult> {
  let last: VoteProblem = "not_sent";
  /** Ya salió un voto de este celular: desde ahí, si no está en la red, no se sabe. */
  let left = false;
  try {
    for (let i = 0; i < TRIES; i++) {
      if (i > 0) await wait(800 * i);
      // Primero el servidor y después la red: así, si alguien se anota en el medio, no parece que el servidor lo inventó.
      const [ballot, list] = await Promise.all([fetchBallot(ballotId, fetchImpl), fetchList(ballotId, fetchImpl)]);
      const { state, chain } = await voteOnChain(contractId, secrets, fetchImpl);
      if (state === "counted") return "already";
      if (state === "closed") return "closed";
      const leaves = await chainLeaves(contractId, chain.enrolled, fetchImpl);
      if (differs(contractId, chain, leaves, ballot, list)) {
        // Con otro contrato no hay nada que esperar. Lo demás puede ser un nodo que va atrás: se mira de nuevo.
        last = "mismatch";
        if (ballot && ballot.contractId !== contractId) break;
        continue;
      }
      // El mínimo se cuenta en la lista de la red: con una lista corta, el voto se podría adivinar.
      if (leaves.length < chain.minEnrolled) {
        last = "too_few";
        break;
      }
      let vote: VoteBody;
      try {
        vote = await prove({ nullifier: secrets.nullifier, trapdoor: secrets.trapdoor, leaves, root: chain.root, pollId: chain.pollId, choice }, onStep);
      } catch (error) {
        const problem = (error as { problem?: ProofProblem }).problem;
        // Alguien se anotó entre un pedido y el otro, o la anotación propia todavía no aparece: se prueba de nuevo.
        last = problem === "download" || problem === "not_in_list" ? problem : "not_sent";
        if (problem === "stale_list" || problem === "not_in_list") continue;
        break;
      }
      onStep("sending");
      await wait(Math.random() * SEND_JITTER_MS);
      left = true;
      const answer = await sendVote(ballotId, vote, fetchImpl, wait).catch(() => "general" as const);
      // Dice que la lista era vieja. Se arma de nuevo con la de la red, y antes se mira que este voto no haya entrado.
      if (answer === "stale_root") continue;
      onStep("confirming");
      const arrived = await confirmVote(contractId, secrets, fetchImpl, wait);
      if (arrived === "counted") return answer === "ok" ? "ok" : "already";
      if (arrived === "closed") return "closed";
      return answer === "invalid" || answer === "busy" || answer === "general" ? answer : "unconfirmed";
    }
    return left ? "general" : last;
  } catch (error) {
    if (error instanceof NodeError) return left ? "unchecked" : "node";
    return left ? "general" : "not_sent";
  }
}
