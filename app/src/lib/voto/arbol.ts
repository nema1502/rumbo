// El árbol de quienes se anotaron, rehecho en el celular desde la lista pública: el mismo que arma el contrato.
// Se pide la lista entera y nunca "mi lugar": pedir un lugar le diría al servidor quién está por votar.
import { hash2 } from "./poseidon.ts";

/** Los pisos del árbol: 2^10, hasta 1.024 personas. Va fijo en la prueba y en el contrato. */
export const LEVELS = 10;

export interface TreePath {
  /** 1 si lo que se trae va a la derecha, 0 si va a la izquierda. */
  sides: number[];
  siblings: bigint[];
  root: bigint;
}

/** El camino de una hoja hasta la raíz, y la raíz que da la lista. */
export function treePath(leaves: bigint[], index: number): TreePath {
  let row = leaves;
  let empty = 0n;
  let i = index;
  const sides: number[] = [];
  const siblings: bigint[] = [];
  for (let level = 0; level < LEVELS; level++) {
    sides.push(i & 1);
    siblings.push(row[i ^ 1] ?? empty);
    const above: bigint[] = [];
    for (let j = 0; j < row.length; j += 2) above.push(hash2(row[j], row[j + 1] ?? empty));
    row = above;
    empty = hash2(empty, empty);
    i >>= 1;
  }
  return { sides, siblings, root: row[0] ?? empty };
}
