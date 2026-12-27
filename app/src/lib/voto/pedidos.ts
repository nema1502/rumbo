// Los pedidos de la votación desde el navegador. Dos caminos que no se tocan: anotarse va con la credencial de la
// persona; leer la votación y votar van sin nada que diga quién es (sin cookies, sin la página de origen, sin la
// credencial ni el correo).
import { timeLimit } from "./archivos.ts";
import { commitmentOf } from "./secretos.ts";
import type { BallotView, ProofProblem, ProofRequest, ProofStep, VoteBody, VoterSecrets } from "./tipos.ts";

export type EnrollProblem = "not_checked_in" | "pending" | "closed" | "full" | "other_device" | "signature_invalid" | "busy" | "blocked" | "general";
/** Con la cuenta propia (Google o el correo) vuelve lo que su cuenta tiene que autorizar, y se repite el pedido con eso. */
export type EnrollResult = { ok: true } | { ok: false; problem: EnrollProblem } | { ok: false; problem: "sign_required"; authEntry: string; validUntilLedger: number };
/** "not_sent": falló antes de mandar nada. "general" y "busy": pudo haber llegado, y no se sabe (isUncertain). */
export type VoteProblem = "closed" | "too_few" | "invalid" | "busy" | "not_in_list" | "download" | "not_sent" | "general";
/** "already": la red ya tenía un voto de este navegador. Solo quien llama sabe si era este mismo. */
export type VoteResult = "ok" | "already" | VoteProblem;
export type VoteStep = ProofStep | "sending";
type Fetch = typeof fetch;

/** El voto pudo haber llegado: hasta saberlo, solo se puede mandar de nuevo el mismo. */
export const isUncertain = (result: VoteResult): boolean => result === "general" || result === "busy";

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
 * servidor no se le pregunta por uno.
 */
export async function peopleAfter(id: string, secrets: VoterSecrets, fetchImpl: Fetch = fetch): Promise<number | null> {
  const { leaves } = await fetchList(id, fetchImpl);
  const mine = leaves.indexOf(commitmentOf(secrets));
  return mine < 0 ? null : leaves.length - 1 - mine;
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

/** Vota: baja la lista entera, arma la prueba en este celular y manda el voto sin nada que diga quién es. */
export async function castVote({ ballotId, secrets, choice, onStep, prove, fetchImpl = fetch, wait = pause }: CastVoteOptions): Promise<VoteResult> {
  let last: VoteProblem = "not_sent";
  let sending = false;
  try {
    for (let i = 0; i < TRIES; i++) {
      if (i > 0) await wait(800 * i);
      const ballot = await fetchBallot(ballotId, fetchImpl);
      if (!ballot || ballot.status === "closed") return "closed";
      const { leaves, root } = await fetchList(ballotId, fetchImpl);
      // El mínimo se cuenta en la lista que se bajó y no en el número que dice el servidor: con una lista corta, el
      // voto se podría adivinar.
      if (leaves.length < ballot.minEnrolled) return "too_few";
      let vote: VoteBody;
      try {
        vote = await prove({ ...secrets, leaves, root, pollId: ballot.pollId, choice }, onStep);
      } catch (error) {
        const problem = (error as { problem?: ProofProblem }).problem;
        if (problem === "download") return "download";
        if (problem !== "stale_list" && problem !== "not_in_list") return "not_sent";
        // Alguien se anotó entre un pedido y el otro, o la anotación propia todavía no aparece: se prueba de nuevo.
        last = problem === "not_in_list" ? "not_in_list" : "not_sent";
        continue;
      }
      onStep("sending");
      await wait(Math.random() * SEND_JITTER_MS);
      sending = true;
      const result = await sendVote(ballotId, vote, fetchImpl, wait);
      if (result !== "stale_root") return result;
      // Con la lista vieja no entró: este voto no está en ningún lado.
      sending = false;
      last = "not_sent";
    }
    return last;
  } catch {
    // Se cortó. Si el voto ya había salido no se sabe si llegó; si no, seguro que no.
    return sending ? "general" : "not_sent";
  }
}
