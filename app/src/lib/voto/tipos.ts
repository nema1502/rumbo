// Lo que viaja entre la votación y la app. Los números grandes van como texto decimal.

/** GET /api/votacion/<id>: lo público de una votación. */
export interface BallotView {
  id: string;
  event: { slug: string; name: string };
  question: string;
  /** `votes` es null con la votación abierta y algún voto contado: cuántos lleva cada opción se dice al cerrar. */
  options: Array<{ label: string; votes: number | null }>;
  checkedIn: number;
  enrolled: number;
  voted: number;
  minEnrolled: number;
  status: "open" | "closed";
  contractId: string;
  explorerUrl: string;
  pollId: string;
  root: string;
}

/** Los tres puntos de la prueba, en hexadecimal, como los pide el contrato. */
export interface ProofHex {
  a: string;
  b: string;
  c: string;
}

/** El pedido del voto, entero. No se le agrega nada: cualquier dato de más diría quién vota. */
export interface VoteBody {
  root: string;
  nullifierHash: string;
  choice: number;
  proof: ProofHex;
}

/** Los dos números secretos de una persona para una votación. No salen del navegador. */
export interface VoterSecrets {
  nullifier: string;
  trapdoor: string;
}

/** Lo que recibe el Web Worker que arma la prueba. */
export interface ProofRequest extends VoterSecrets {
  leaves: string[];
  root: string;
  pollId: string;
  choice: number;
}

/** Por qué no se pudo armar la prueba. */
export type ProofProblem = "download" | "stale_list" | "not_in_list" | "failed";
export type ProofStep = "downloading" | "building";
export type ProofReply = { type: "step"; step: ProofStep } | { type: "done"; vote: VoteBody } | { type: "error"; problem: ProofProblem };
