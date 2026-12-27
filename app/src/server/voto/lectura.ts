// Lo que se muestra de una votación sale del contrato, no de la base: así lo que ve la gente es lo mismo que puede
// comprobar cualquiera. Una copia corta en memoria evita preguntarle a la red en cada visita (una pantalla con el
// resultado en vivo se abre en cien celulares a la vez).
import type { BallotView } from "../../lib/voto/tipos.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import type { Repo } from "../repo.ts";
import { voteChain, type BallotOnChain } from "./contrato.ts";
import { lastRoots } from "../../lib/voto/arbol.ts";
import { countCheckedIn, type Ballot } from "./tabla.ts";

/** Cuánto vale la copia. */
const FRESH_MS = 3_000;
/** Cuántos compromisos se le piden por vez a la red. */
const LEAVES_PAGE = 100;
/** Cuántas raíces recuerda el contrato (ROOTS): un voto armado con una más vieja no entra. */
const ROOTS_KEPT = 32;
/** Una raíz que no figura puede ser de recién: se vuelve a leer, como mucho una vez por segundo. */
const RECHECK_MS = 1_000;
/** De cuántas votaciones se guarda copia. */
const MAX_COPIES = 200;

interface Copy {
  at: number;
  value: BallotOnChain | null;
  pending: Promise<BallotOnChain> | null;
  /** La lista solo crece y su orden no cambia: lo ya leído no se vuelve a pedir. */
  leaves: string[];
  /** Con cuánta gente en la lista existió cada una de las últimas raíces, y para cuántos anotados se calculó. */
  roots: { enrolled: number; sizes: Map<string, number> } | null;
  /** Los números de votante que el contrato ya dio por usados. Son públicos y no dicen de quién son. */
  used: Set<string>;
}

declare global {
  var __rumboVoteCopies: Map<string, Copy> | undefined;
}

function copyOf(contractId: string): Copy {
  const all = (globalThis.__rumboVoteCopies ??= new Map());
  let copy = all.get(contractId);
  if (!copy) {
    if (all.size >= MAX_COPIES) all.delete(all.keys().next().value as string);
    copy = { at: 0, value: null, pending: null, leaves: [], roots: null, used: new Set() };
    all.set(contractId, copy);
  }
  return copy;
}

/** Algo cambió desde acá (una anotación, un voto, el cierre): la próxima lectura le pregunta a la red. */
export function forgetCopy(contractId: string): void {
  const copy = globalThis.__rumboVoteCopies?.get(contractId);
  if (!copy) return;
  copy.at = 0;
  copy.pending = null;
}

/** El contrato como estaba hace menos de tres segundos. Si la red no contesta, lo último que se supo. */
export async function readBallot(contractId: string): Promise<BallotOnChain> {
  const copy = copyOf(contractId);
  if (copy.value && Date.now() - copy.at < FRESH_MS) return copy.value;
  if (!copy.pending) {
    const reading: Promise<BallotOnChain> = voteChain()
      .info(contractId)
      .then((value) => {
        // Si algo cambió mientras se leía (forgetCopy), esto ya es viejo: sirve para quien lo pidió y no se guarda.
        if (copy.pending === reading) {
          copy.value = value;
          copy.at = Date.now();
        }
        return value;
      })
      .finally(() => {
        if (copy.pending === reading) copy.pending = null;
      });
    copy.pending = reading;
  }
  try {
    return await copy.pending;
  } catch (error) {
    if (copy.value) return copy.value;
    throw error;
  }
}

/**
 * Los compromisos en orden, con la raíz que les corresponde. Las dos cosas salen de la misma lectura: si alguien se
 * anota en el medio, la lista no trae a quien esa raíz todavía no incluye, y quien vota puede rehacer el árbol.
 */
export async function ballotLeaves(ballot: Ballot): Promise<{ leaves: string[]; root: string }> {
  const { enrolled, root } = await readBallot(ballot.contractId);
  const copy = copyOf(ballot.contractId);
  while (copy.leaves.length < enrolled) {
    const from = copy.leaves.length;
    const page = await voteChain().leaves(ballot.contractId, from, Math.min(LEAVES_PAGE, enrolled - from));
    if (page.length === 0) throw new Error("La red devolvió menos anotados de los que dice la votación");
    // Otro pedido pudo sumar la misma página mientras tanto: se escribe en su lugar, no al final.
    page.forEach((leaf, i) => {
      copy.leaves[from + i] = leaf;
    });
  }
  return { leaves: copy.leaves.slice(0, enrolled), root };
}

async function sizeOfRoot(ballot: Ballot, root: string): Promise<{ enrolled: number; size: number | null }> {
  const { enrolled, root: current } = await readBallot(ballot.contractId);
  if (root === current) return { enrolled, size: enrolled };
  const { leaves } = await ballotLeaves(ballot);
  const copy = copyOf(ballot.contractId);
  if (copy.roots?.enrolled !== leaves.length) {
    const roots = lastRoots(leaves.map(BigInt), ROOTS_KEPT);
    copy.roots = { enrolled: leaves.length, sizes: new Map(roots.map((r, i) => [String(r), leaves.length - roots.length + i + 1])) };
  }
  return { enrolled, size: copy.roots.sizes.get(root) ?? null };
}

/**
 * Lo que se sabe de un voto sin preguntarle a la red por él: si ya hay gente suficiente, si su raíz es una de las que
 * el contrato recuerda y si su número ya se usó. Mandar mil votos con una raíz inventada no le cuesta nada al nodo.
 */
export async function rejectedWithoutAsking(ballot: Ballot, vote: { root: string; nullifierHash: string }): Promise<"too_few" | "stale_root" | "already_voted" | null> {
  let known = await sizeOfRoot(ballot, vote.root);
  const copy = copyOf(ballot.contractId);
  if ((known.size === null || known.enrolled < ballot.minEnrolled) && Date.now() - copy.at >= RECHECK_MS) {
    copy.at = 0;
    known = await sizeOfRoot(ballot, vote.root);
  }
  if (known.enrolled < ballot.minEnrolled) return "too_few";
  if (known.size === null) return "stale_root";
  if (known.size < ballot.minEnrolled) return "too_few";
  return copy.used.has(vote.nullifierHash) ? "already_voted" : null;
}

/** El contrato dijo que ese número ya votó: la próxima vez se contesta sin preguntarle. */
export function rememberUsed(contractId: string, nullifierHash: string): void {
  copyOf(contractId).used.add(nullifierHash);
}

/**
 * Lo que se le contesta a cualquiera. Abierta, cuántos votaron y no cuántos lleva cada opción: con el conteo a la vista, quien
 * está al lado sabría qué votaste. El que quiera lo lee igual en la red, y la página lo dice.
 */
export async function publicBallot(repo: Repo, ballot: Ballot): Promise<BallotView | null> {
  const state = await ballotState(repo, ballot);
  if (!state || state.status === "closed" || state.voted === 0) return state;
  return { ...state, options: state.options.map(({ label }) => ({ label, votes: null })) };
}

/** Una votación entera, como está en la red. */
export async function ballotState(repo: Repo, ballot: Ballot): Promise<BallotView | null> {
  const event = await repo.getEventById(ballot.eventId);
  if (!event) return null;
  const [chain, checkedIn] = await Promise.all([readBallot(ballot.contractId), countCheckedIn(event.id)]);
  return {
    id: ballot.id,
    event: { slug: event.slug, name: event.name },
    question: ballot.question,
    options: ballot.options.map((label, i) => ({ label, votes: chain.tally[i] ?? 0 })),
    checkedIn,
    enrolled: chain.enrolled,
    voted: chain.votes,
    minEnrolled: ballot.minEnrolled,
    status: ballot.status === "closed" || chain.closed ? "closed" : "open",
    contractId: ballot.contractId,
    explorerUrl: explorerUrl(reportNetwork(), "contract", ballot.contractId),
    pollId: chain.pollId,
    root: chain.root,
  };
}
