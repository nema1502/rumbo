// Lo que se muestra de una votación sale del contrato, no de la base: así lo que ve la gente es lo mismo que puede
// comprobar cualquiera. Una copia corta en memoria evita preguntarle a la red en cada visita (una pantalla con el
// resultado en vivo se abre en cien celulares a la vez).
import type { BallotView } from "../../lib/voto/tipos.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import type { Repo } from "../repo.ts";
import { voteChain, type BallotOnChain } from "./contrato.ts";
import { countCheckedIn, type Ballot } from "./tabla.ts";

/** Cuánto vale la copia. */
const FRESH_MS = 3_000;
/** Cuántos compromisos se le piden por vez a la red. */
const LEAVES_PAGE = 100;
/** De cuántas votaciones se guarda copia. */
const MAX_COPIES = 200;

interface Copy {
  at: number;
  value: BallotOnChain | null;
  pending: Promise<BallotOnChain> | null;
  /** La lista solo crece y su orden no cambia: lo ya leído no se vuelve a pedir. */
  leaves: string[];
}

declare global {
  var __rumboVoteCopies: Map<string, Copy> | undefined;
}

function copyOf(contractId: string): Copy {
  const all = (globalThis.__rumboVoteCopies ??= new Map());
  let copy = all.get(contractId);
  if (!copy) {
    if (all.size >= MAX_COPIES) all.delete(all.keys().next().value as string);
    copy = { at: 0, value: null, pending: null, leaves: [] };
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

/** Lo público de una votación. */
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
