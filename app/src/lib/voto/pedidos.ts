// Los pedidos de la votación desde el navegador. Dos caminos que no se tocan: anotarse va con la credencial de la
// persona; leer la votación y votar van sin nada que diga quién es (sin cookies, sin la página de origen, sin la
// credencial ni el correo).
//
// Al servidor no se le cree ni la lista ni la respuesta. La lista con la que se arma el voto se lee en la red (nodo.ts):
// con una inventada, donde una sola persona fuera de verdad, el servidor sabría de quién es el voto que recibe. Y un
// voto cuenta recién cuando se lo ve en la red, porque ahí se borra lo único con lo que se puede mandar de nuevo.
//
// Desde que la persona se anota, la votación se pide por la dirección de su contrato y no por el id que dio el servidor
// con la credencial: un id distinto para cada persona, todos de la misma votación, le pondría nombre a cada voto.
import { timeLimit } from "../time-limit.ts";
import { MIX_PEOPLE } from "./mezcla.ts";
import { NodeError, chainBallot, chainHasVote, chainLeaves, checkEnrollEntry, type ChainBallot } from "./nodo.ts";
import { hash2 } from "./poseidon.ts";
import { commitmentOf } from "./secretos.ts";
import type { BallotView, ProofProblem, ProofRequest, ProofStep, VoteBody, VoterSecrets } from "./tipos.ts";

export type EnrollProblem = "not_checked_in" | "pending" | "closed" | "full" | "other_device" | "signature_invalid" | "busy" | "blocked" | "mismatch" | "general";
/**
 * Con la cuenta propia (Google o el correo) vuelve lo que esa cuenta tiene que autorizar, ya comprobado, y se repite el
 * pedido con eso. `sign` es null si todavía no se sabe con qué cuenta: no hay contra qué comprobarlo.
 */
export type EnrollResult = { ok: true } | { ok: false; problem: EnrollProblem } | { ok: false; problem: "sign_required"; sign: { authEntry: string; validUntilLedger: number } | null };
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
/** Anotarse y votar hacen fila en el servidor, que corta a los cinco minutos. Sin tope, no contestar nunca sería perder el voto sin avisar. */
const SEND_MAX_MS = 310_000;

const ballotUrl = (id: string) => `/api/votacion/${encodeURIComponent(id)}`;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Lo público de una votación, por su id o por la dirección de su contrato. null si no existe. */
export async function fetchBallot(id: string, fetchImpl: Fetch = fetch): Promise<BallotView | null> {
  const response = await fetchImpl(ballotUrl(id), { ...ANONYMOUS, signal: timeLimit(READ_MAX_MS) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(String(response.status));
  const ballot = (await response.json()) as BallotView;
  if (!Array.isArray(ballot?.options)) throw new Error("incompleta");
  return ballot;
}

/** La lista pública de quienes se anotaron, entera y en orden, y la raíz que le corresponde. */
export async function fetchList(id: string, fetchImpl: Fetch = fetch): Promise<{ leaves: string[]; root: string }> {
  const response = await fetchImpl(`${ballotUrl(id)}/hojas`, { ...ANONYMOUS, signal: timeLimit(READ_MAX_MS) });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as { leaves: string[]; root: string };
}

/**
 * Cuántas personas se anotaron después de quien tiene estos secretos (`after`, null si no está en la lista). Se busca
 * acá: al servidor no se le pregunta por uno. Al servidor se le cree solo para esperar, y solo hasta `opensAt`:
 *   - si dice que ya hay bastante gente para mezclar el voto, se cuenta en la red, porque votar antes de tiempo lo delata;
 *   - pasada la espera, o si dice que esta persona no está, también: con "todavía falta gente" la podría tener ahí hasta
 *     que cierre. En ese caso vuelve además lo que dice la red (`chain`).
 */
export async function peopleAfter(contractId: string, secrets: VoterSecrets, opensAt: number | undefined, fetchImpl: Fetch = fetch, now = Date.now()): Promise<{ after: number | null; chain?: ChainBallot }> {
  const commitment = commitmentOf(secrets);
  const count = (leaves: string[]) => (leaves.includes(commitment) ? leaves.length - 1 - leaves.indexOf(commitment) : null);
  const said = count((await fetchList(contractId, fetchImpl)).leaves);
  const enough = said !== null && said >= MIX_PEOPLE;
  if (!enough && (opensAt === undefined || (said !== null && now < opensAt))) return { after: said };
  try {
    const chain = await chainBallot(contractId, fetchImpl);
    return { after: count(await chainLeaves(contractId, chain.enrolled, fetchImpl)), chain };
  } catch {
    return { after: 0 };
  }
}

/** Si esta persona quedó en la lista de la red. null si la red no contesta. Se mira unas veces: puede tardar unos segundos. */
async function onTheList(contractId: string, secrets: VoterSecrets, fetchImpl: Fetch, wait: (ms: number) => Promise<void>): Promise<boolean | null> {
  let seen: boolean | null = null;
  for (let i = 0; i < CONFIRM_TRIES; i++) {
    if (i > 0) await wait(CONFIRM_WAIT_MS);
    try {
      const { enrolled } = await chainBallot(contractId, fetchImpl);
      if ((await chainLeaves(contractId, enrolled, fetchImpl)).includes(commitmentOf(secrets))) return true;
      seen = false;
    } catch {
      /* se prueba de nuevo */
    }
  }
  return seen;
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
  /** El contrato guardado con los secretos: ahí tiene que quedar anotada. */
  contractId: string;
  secrets: VoterSecrets;
  /** La cuenta propia con la que entró, si ya entró, y en el segundo paso lo que firmó. */
  account?: string;
  signedAuthEntry?: string;
}

/**
 * Anota a la persona de esta credencial. Quien toca el botón apenas entra, o cuando lo tocan todos, no ve un error: se
 * espera. Que quedó anotada se comprueba en la red: si no, se enteraría recién al querer votar, quizás ya cerrada. Si
 * la red no contesta se sigue igual, porque al votar se lee otra vez.
 */
export async function enroll(request: EnrollRequest, fetchImpl: Fetch = fetch, wait: (ms: number) => Promise<void> = pause): Promise<EnrollResult> {
  for (let i = 1; ; i++) {
    const result = await enrollOnce(request, fetchImpl);
    const tries = result.ok ? 0 : result.problem === "pending" ? ENTRY_TRIES : result.problem === "busy" ? BUSY_TRIES : 0;
    if (result.ok && (await onTheList(request.contractId, request.secrets, fetchImpl, wait)) === false) return { ok: false, problem: "mismatch" };
    if (i >= tries) return result;
    await wait(ENTRY_WAIT_MS + (tries === BUSY_TRIES ? Math.random() * ENTRY_WAIT_MS : 0));
  }
}

/** Un pedido de anotarse. De los secretos solo viaja el compromiso. */
async function enrollOnce({ passId, accessKey, ballotId, contractId, secrets, account, signedAuthEntry }: EnrollRequest, fetchImpl: Fetch): Promise<EnrollResult> {
  const failed = (problem: EnrollProblem): EnrollResult => ({ ok: false, problem });
  try {
    const response = await fetchImpl(`/api/pase/${encodeURIComponent(passId)}/votacion?k=${encodeURIComponent(accessKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ballotId, commitment: commitmentOf(secrets), signedAuthEntry }),
      cache: "no-store",
      signal: timeLimit(SEND_MAX_MS),
    });
    if (response.ok) return { ok: true };
    const data = (await response.json().catch(() => ({}))) as { error?: string; pending?: boolean; authEntry?: string; validUntilLedger?: number };
    switch (data.error) {
      case "sign_required": {
        if (!account) return { ok: false, problem: "sign_required", sign: null };
        if (!data.authEntry || !data.validUntilLedger) return failed("general");
        const entry = checkEnrollEntry(data.authEntry, contractId, account, commitmentOf(secrets));
        if (entry !== "ok") return failed(entry === "other_account" ? "signature_invalid" : "mismatch");
        return { ok: false, problem: "sign_required", sign: { authEntry: data.authEntry, validUntilLedger: data.validUntilLedger } };
      }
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
  /** El contrato guardado al anotarse. El que diga el servidor ahora tiene que ser el mismo. */
  contractId: string;
  secrets: VoterSecrets;
  choice: number;
  /** Los nombres que vio quien vota, en orden. A la red va solo el número: con otro orden sería otro voto. */
  options: string[];
  onStep: (step: VoteStep) => void;
  /** Arma la prueba en otro hilo (correrPrueba). Rechaza con { problem }. */
  prove: (request: ProofRequest, onStep: (step: ProofStep) => void) => Promise<VoteBody>;
  /** Cuánto se espera como mucho, al azar, entre armar el voto y mandarlo. */
  jitterMs?: number;
  fetchImpl?: Fetch;
  wait?: (ms: number) => Promise<void>;
}

/** Manda el voto ya armado. Si hay fila, espera un rato y manda el mismo. */
async function sendVote(contractId: string, vote: VoteBody, fetchImpl: Fetch, wait: (ms: number) => Promise<void>): Promise<"stale_root" | VoteResult> {
  // Campo por campo: lo que no está acá no sale del navegador.
  const { root, nullifierHash, choice, proof } = vote;
  const body = JSON.stringify({ root, nullifierHash, choice, proof: { a: proof.a, b: proof.b, c: proof.c } });
  for (let i = 0; ; i++) {
    const response = await fetchImpl(`${ballotUrl(contractId)}/votar`, { ...ANONYMOUS, method: "POST", headers: { "content-type": "application/json" }, body, signal: timeLimit(SEND_MAX_MS) });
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
function differs(contractId: string, options: string[], chain: ChainBallot, leaves: string[], ballot: BallotView | null, list: { leaves: string[]; root: string }): boolean {
  if (!ballot || ballot.contractId !== contractId || ballot.pollId !== chain.pollId || ballot.minEnrolled !== chain.minEnrolled) return true;
  if (ballot.status === "closed" && !chain.closed) return true;
  if (ballot.options.length !== options.length || ballot.options.some((o, i) => o.label !== options[i])) return true;
  // El servidor puede ir unos segundos atrás, y faltarle quien se anotó recién. Sobrarle gente, o traer a otra, no.
  if (list.leaves.length > leaves.length || list.leaves.some((leaf, i) => leaf !== leaves[i])) return true;
  return list.leaves.length === leaves.length && list.root !== chain.root;
}

/**
 * Busca el voto en la red unas veces, o que haya cerrado. Lanza NodeError si no contestó ninguna. También es lo que se
 * mira cuando el servidor dice que la votación cerró: se cree recién si lo dice la red.
 */
export async function confirmVote(contractId: string, secrets: VoterSecrets, fetchImpl: Fetch = fetch, wait: (ms: number) => Promise<void> = pause): Promise<"counted" | "closed" | "open"> {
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
export async function castVote({ contractId, secrets, choice, options, onStep, prove, jitterMs = SEND_JITTER_MS, fetchImpl = fetch, wait = pause }: CastVoteOptions): Promise<VoteResult> {
  let last: VoteProblem = "not_sent";
  /** Ya salió un voto de este celular: desde ahí, si no está en la red, no se sabe. */
  let left = false;
  try {
    for (let i = 0; i < TRIES; i++) {
      if (i > 0) await wait(800 * i);
      // Primero el servidor y después la red: así, si alguien se anota en el medio, no parece que el servidor lo inventó.
      const [ballot, list] = await Promise.all([fetchBallot(contractId, fetchImpl), fetchList(contractId, fetchImpl)]);
      const { state, chain } = await voteOnChain(contractId, secrets, fetchImpl);
      if (state === "counted") return "already";
      if (state === "closed") return "closed";
      const leaves = await chainLeaves(contractId, chain.enrolled, fetchImpl);
      if (differs(contractId, options, chain, leaves, ballot, list)) {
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
      await wait(Math.random() * jitterMs);
      left = true;
      const answer = await sendVote(contractId, vote, fetchImpl, wait).catch(() => "general" as const);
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
