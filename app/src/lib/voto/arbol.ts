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

/**
 * Las raíces que tuvo la lista con sus últimas `count` anotaciones, de la más vieja a la última: con n personas la
 * raíz es otra, y el contrato acepta votos armados con cualquiera de las últimas. El árbol de quienes ya estaban se
 * arma una vez, y por cada anotación siguiente se rehace solo su camino.
 */
export function lastRoots(leaves: bigint[], count: number): bigint[] {
  const start = Math.max(0, leaves.length - count);
  const empties = [0n];
  const rows: bigint[][] = [leaves.slice(0, start)];
  for (let level = 0; level < LEVELS; level++) {
    const above: bigint[] = [];
    for (let j = 0; j < rows[level].length; j += 2) above.push(hash2(rows[level][j], rows[level][j + 1] ?? empties[level]));
    rows.push(above);
    empties.push(hash2(empties[level], empties[level]));
  }
  return leaves.slice(start).map((leaf, offset) => {
    let i = start + offset;
    rows[0][i] = leaf;
    for (let level = 0; level < LEVELS; level++) {
      i >>= 1;
      rows[level + 1][i] = hash2(rows[level][2 * i], rows[level][2 * i + 1] ?? empties[level]);
    }
    return rows[LEVELS][0];
  });
}
