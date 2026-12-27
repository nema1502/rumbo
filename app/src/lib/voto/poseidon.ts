// La cuenta que comparten el celular de quien vota, la prueba y el contrato: Poseidon de dos entradas sobre
// BLS12-381. Estado [0, a, b], 8 vueltas completas y 56 parciales, y sale el primer lugar.
// Está escrita acá porque el Poseidon de circomlibjs da otro número que el de soroban-poseidon
// (tests/voto-poseidon.test.mjs lo comprueba con el vector conocido).
import { MIX, ROUND_CONSTANTS } from "./constantes-poseidon.ts";

/** El tope de los números con los que se trabaja: el orden del campo escalar de BLS12-381. */
export const FIELD = 0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n;

const ROUNDS = 64;
const FULL_EACH_SIDE = 4;

function fifthPower(x: bigint): bigint {
  const squared = (x * x) % FIELD;
  return (((squared * squared) % FIELD) * x) % FIELD;
}

/** Poseidon(a, b). */
export function hash2(a: bigint, b: bigint): bigint {
  let state = [0n, a, b];
  for (let round = 0; round < ROUNDS; round++) {
    const full = round < FULL_EACH_SIDE || round >= ROUNDS - FULL_EACH_SIDE;
    const mixed = state.map((x, i) => {
      const added = x + ROUND_CONSTANTS[round][i];
      return full || i === 0 ? fifthPower(added) : added;
    });
    state = MIX.map((row) => (row[0] * mixed[0] + row[1] * mixed[1] + row[2] * mixed[2]) % FIELD);
  }
  return state[0];
}

/** Un número al azar menor que FIELD, parejo: si se pasa, se tira de nuevo. */
export function randomNumber(source: Pick<Crypto, "getRandomValues"> = crypto): bigint {
  for (;;) {
    const bytes = source.getRandomValues(new Uint8Array(32));
    bytes[0] &= 0x7f;
    const n = BigInt("0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""));
    if (n < FIELD) return n;
  }
}
