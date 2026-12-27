// Los pedidos de la votación desde el navegador. Dos caminos que no se tocan: anotarse va con la credencial de la
// persona; leer la votación y votar van sin nada que diga quién es (sin cookies, sin la página de origen, sin la
// credencial ni el correo).
import { commitmentOf } from "./secretos.ts";
import type { BallotView, ProofProblem, ProofRequest, ProofStep, VoteBody, VoterSecrets } from "./tipos.ts";

export type EnrollProblem = "not_checked_in" | "closed" | "full" | "sign_required" | "other_device" | "general";
export type VoteProblem = "closed" | "too_few" | "invalid" | "busy" | "not_in_list" | "download" | "general";
export type VoteStep = ProofStep | "sending";
type Fetch = typeof fetch;

const ANONYMOUS: RequestInit = { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" };
const TRIES = 4;
const RESENDS = 4;

const ballotUrl = (id: string) => `/api/votacion/${encodeURIComponent(id)}`;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Lo público de una votación. null si no existe. */
export async function fetchBallot(id: string, fetchImpl: Fetch = fetch): Promise<BallotView | null> {
  const response = await fetchImpl(ballotUrl(id), ANONYMOUS);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as BallotView;
}

/** La lista pública de quienes se anotaron, entera y en orden. */
export async function fetchLeaves(id: string, fetchImpl: Fetch = fetch): Promise<string[]> {
  const response = await fetchImpl(`${ballotUrl(id)}/hojas`, ANONYMOUS);
  if (!response.ok) throw new Error(String(response.status));
  return ((await response.json()) as { leaves: string[] }).leaves;
}

/** Si los secretos de este navegador ya están en la lista. */
export async function isEnrolled(id: string, secrets: VoterSecrets, fetchImpl: Fetch = fetch): Promise<boolean> {
  return (await fetchLeaves(id, fetchImpl)).includes(commitmentOf(secrets));
}

const ENROLL_PROBLEMS: readonly string[] = ["not_checked_in", "closed", "full", "sign_required"];

/** Anota a la persona de esta credencial. Solo viaja el compromiso. */
export async function enroll(
  { passId, accessKey, ballotId, secrets }: { passId: string; accessKey: string; ballotId: string; secrets: VoterSecrets },
  fetchImpl: Fetch = fetch,
): Promise<"ok" | EnrollProblem> {
  try {
    const response = await fetchImpl(`/api/pase/${encodeURIComponent(passId)}/votacion?k=${encodeURIComponent(accessKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ballotId, commitment: commitmentOf(secrets) }),
      cache: "no-store",
    });
    if (response.ok) return "ok";
    const { error } = (await response.json().catch(() => ({}))) as { error?: string };
    // Anotada con estos mismos secretos (el pedido anterior llegó y su respuesta no) o desde otro navegador.
    if (error === "already_enrolled") return (await isEnrolled(ballotId, secrets, fetchImpl)) ? "ok" : "other_device";
    return error && ENROLL_PROBLEMS.includes(error) ? (error as EnrollProblem) : "general";
  } catch {
    return "general";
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
async function sendVote(ballotId: string, vote: VoteBody, fetchImpl: Fetch, wait: (ms: number) => Promise<void>): Promise<"ok" | "stale_root" | VoteProblem> {
  // Campo por campo: lo que no está acá no sale del navegador.
  const { root, nullifierHash, choice, proof } = vote;
  const body = JSON.stringify({ root, nullifierHash, choice, proof: { a: proof.a, b: proof.b, c: proof.c } });
  for (let i = 0; ; i++) {
    const response = await fetchImpl(`${ballotUrl(ballotId)}/votar`, { ...ANONYMOUS, method: "POST", headers: { "content-type": "application/json" }, body });
    // La respuesta trae el enlace a este voto en el registro público. No se muestra ni se guarda: diría qué votó.
    if (response.ok) return "ok";
    const { error } = (await response.json().catch(() => ({}))) as { error?: string };
    // Solo este navegador puede armar este voto: si ya estaba, es que el intento anterior llegó.
    if (error === "already_voted") return "ok";
    if (error === "stale_root" || error === "closed" || error === "too_few" || error === "invalid") return error;
    if (error !== "busy" && response.status !== 429 && response.status !== 503) return "general";
    if (i + 1 >= RESENDS) return "busy";
    // Con algo de azar, para que quienes esperan no vuelvan todos juntos.
    await wait(1500 * (i + 1) + Math.random() * 1500);
  }
}

/** Vota: baja la lista entera, arma la prueba en este celular y manda el voto sin nada que diga quién es. */
export async function castVote({ ballotId, secrets, choice, onStep, prove, fetchImpl = fetch, wait = pause }: CastVoteOptions): Promise<"ok" | VoteProblem> {
  let last: VoteProblem = "general";
  try {
    for (let i = 0; i < TRIES; i++) {
      if (i > 0) await wait(800 * i);
      const ballot = await fetchBallot(ballotId, fetchImpl);
      if (!ballot || ballot.status === "closed") return "closed";
      const leaves = await fetchLeaves(ballotId, fetchImpl);
      // El mínimo se cuenta en la lista que se bajó y no en el número que dice el servidor: con una lista corta, el
      // voto se podría adivinar.
      if (leaves.length < ballot.minEnrolled) return "too_few";
      let vote: VoteBody;
      try {
        vote = await prove({ ...secrets, leaves, root: ballot.root, pollId: ballot.pollId, choice }, onStep);
      } catch (error) {
        const problem = (error as { problem?: ProofProblem }).problem;
        if (problem === "download") return "download";
        if (problem !== "stale_list" && problem !== "not_in_list") return "general";
        // Alguien se anotó entre un pedido y el otro, o la anotación propia todavía no aparece: se prueba de nuevo.
        last = problem === "not_in_list" ? "not_in_list" : "general";
        continue;
      }
      onStep("sending");
      const result = await sendVote(ballotId, vote, fetchImpl, wait);
      if (result !== "stale_root") return result;
      last = "busy";
    }
    return last;
  } catch {
    return "general";
  }
}
