// El Poseidon y el árbol del contrato, en JavaScript. Dan los mismos números que
// el circuito y que la red: h2(1, 2) = 0x3fb8310b...e5fa.
import { MDS, RC } from "./poseidon-constants.gen.mjs";

export const LEVELS = 10;
/** El orden del campo escalar de BLS12-381. */
export const R = 0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n;

const pow5 = (x) => {
  const x2 = (x * x) % R;
  return (((x2 * x2) % R) * x) % R;
};

export function hash2(a, b) {
  let state = [0n, BigInt(a), BigInt(b)];
  for (let round = 0; round < 64; round++) {
    const full = round < 4 || round >= 60;
    state = state.map((x, i) => (full || i === 0 ? pow5(x + RC[round][i]) : x + RC[round][i]));
    state = MDS.map((row) => (row[0] * state[0] + row[1] * state[1] + row[2] * state[2]) % R);
  }
  return state[0];
}

/** El camino de una hoja hasta la raíz. `lados` y `hermanos` se llaman así porque
 *  son las entradas del circuito. */
export function merklePath(leaves, index) {
  let level = leaves.map(BigInt);
  let zero = 0n;
  const lados = [];
  const hermanos = [];
  for (let n = 0; n < LEVELS; n++) {
    lados.push(index & 1);
    hermanos.push(level[index ^ 1] ?? zero);
    const above = [];
    for (let i = 0; i < level.length; i += 2) above.push(hash2(level[i], level[i + 1] ?? zero));
    level = above;
    zero = hash2(zero, zero);
    index >>= 1;
  }
  return { lados, hermanos, root: level[0] };
}
