// In English: builds the zero-knowledge proof that a voter is on the list, without saying who. It runs in a Web Worker, on the
// voter's phone.
//
// Arma la prueba de que quien vota está en la lista, sin decir cuál es. Corre en el Web Worker (prueba.worker.ts) y
// en las pruebas con Node: el probador y los dos archivos entran por parámetro.
import { treePath } from "./arbol.ts";
import { hash2 } from "./poseidon.ts";
import type { ProofHex, ProofProblem, ProofRequest, VoteBody } from "./tipos.ts";

export interface Groth16Proof {
  pi_a: string[];
  pi_b: string[][];
  pi_c: string[];
}

export interface Prover {
  fullProve(
    input: Record<string, unknown>,
    wasm: Uint8Array,
    zkey: Uint8Array,
    logger?: undefined,
    witnessOptions?: undefined,
    proverOptions?: { singleThread?: boolean },
  ): Promise<{ proof: Groth16Proof; publicSignals: string[] }>;
}

export class ProofError extends Error {
  readonly problem: ProofProblem;
  constructor(problem: ProofProblem) {
    super(problem);
    this.name = "ProofError";
    this.problem = problem;
  }
}

// Cada coordenada en 48 bytes. En el punto de dos partes va primero la segunda (la imaginaria): así lo lee la red, y
// el probador lo entrega al revés.
const coordinate = (n: string) => BigInt(n).toString(16).padStart(96, "0");
const point1 = ([x, y]: string[]) => coordinate(x) + coordinate(y);
const point2 = ([[x0, x1], [y0, y1]]: string[][]) => coordinate(x1) + coordinate(x0) + coordinate(y1) + coordinate(y0);

export function proofToHex(proof: Groth16Proof): ProofHex {
  return { a: point1(proof.pi_a), b: point2(proof.pi_b), c: point1(proof.pi_c) };
}

/**
 * Rehace el árbol con la lista pública y lo compara con la raíz de la votación. Si no da, la lista cambió mientras
 * se la bajaba (o no es la verdadera) y no se arma nada con ella.
 */
export function checkedPath(request: Pick<ProofRequest, "leaves" | "root" | "nullifier" | "trapdoor">) {
  const leaves = request.leaves.map(BigInt);
  const mine = leaves.indexOf(hash2(BigInt(request.nullifier), BigInt(request.trapdoor)));
  const path = treePath(leaves, Math.max(mine, 0));
  if (path.root !== BigInt(request.root)) throw new ProofError("stale_list");
  if (mine < 0) throw new ProofError("not_in_list");
  return path;
}

export async function buildVote(prover: Prover, wasm: Uint8Array, zkey: Uint8Array, request: ProofRequest): Promise<VoteBody> {
  const { sides, siblings, root } = checkedPath(request);
  const nullifier = BigInt(request.nullifier);
  const pollId = BigInt(request.pollId);
  const nullifierHash = hash2(nullifier, pollId);
  const { choice } = request;
  // Los nombres de las entradas son los del circuito.
  const input = { root, nullifierHash, pollId, choice, nullifier, trapdoor: BigInt(request.trapdoor), lados: sides, hermanos: siblings };
  // Un solo hilo: ya corre fuera de la pantalla, y abrir más hilos adentro de otro no anda en todos los celulares.
  const { proof, publicSignals } = await prover.fullProve(input, wasm, zkey, undefined, undefined, { singleThread: true });
  if (publicSignals.join() !== [root, nullifierHash, pollId, choice].join()) throw new ProofError("failed");
  return { root: String(root), nullifierHash: String(nullifierHash), choice, proof: proofToHex(proof) };
}
