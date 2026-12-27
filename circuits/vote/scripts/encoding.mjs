// De los puntos de snarkjs (texto en base 10) a los bytes que pide Soroban en
// BLS12-381: cada coordenada en 48 bytes, de mayor a menor, y en G2 primero la
// parte imaginaria (c1) y después la real (c0). snarkjs las entrega al revés.
const coordinate = (n) => BigInt(n).toString(16).padStart(96, "0");
export const g1 = ([x, y]) => coordinate(x) + coordinate(y);
export const g2 = ([[x0, x1], [y0, y1]]) => coordinate(x1) + coordinate(x0) + coordinate(y1) + coordinate(y0);
export const encodeProof = (proof) => ({ a: g1(proof.pi_a), b: g2(proof.pi_b), c: g1(proof.pi_c) });
