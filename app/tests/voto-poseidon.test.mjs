// La cuenta del celular tiene que dar lo mismo que la del contrato: si difiere en un número, ningún voto entra.
import assert from "node:assert/strict";
import { test } from "node:test";

const { FIELD, hash2, randomNumber } = await import("../src/lib/voto/poseidon.ts");
const { LEVELS, treePath } = await import("../src/lib/voto/arbol.ts");

// El vector de soroban-poseidon 28.0.0 (BLS12-381, tres lugares), comprobado también con el contrato en la red de prueba.
const UNO_DOS = 0x3fb8310b0e962b75bffec5f9cfcbf3f965a7b1d2dcac8d95ccb13d434e08e5fan;

test("Poseidon(1, 2) da el número de soroban-poseidon", () => {
  assert.equal(hash2(1n, 2n), UNO_DOS);
});

test("el orden de las entradas importa y el resultado siempre entra en el campo", () => {
  assert.notEqual(hash2(2n, 1n), UNO_DOS);
  for (const n of [0n, 1n, FIELD - 1n]) assert.ok(hash2(n, n) >= 0n && hash2(n, n) < FIELD);
});

/** La raíz escrita de la forma más directa: las 1.024 hojas, con cero donde no hay nadie. */
function raizLarga(hojas) {
  let fila = Array.from({ length: 2 ** LEVELS }, (_, i) => hojas[i] ?? 0n);
  while (fila.length > 1) fila = Array.from({ length: fila.length / 2 }, (_, i) => hash2(fila[2 * i], fila[2 * i + 1]));
  return fila[0];
}

test("el árbol corto da la misma raíz que el entero, y cada camino vuelve a esa raíz", () => {
  for (const cuantas of [1, 2, 3, 7]) {
    const hojas = Array.from({ length: cuantas }, (_, i) => hash2(BigInt(i), 99n));
    const raiz = raizLarga(hojas);
    hojas.forEach((hoja, i) => {
      const { sides, siblings, root } = treePath(hojas, i);
      assert.equal(root, raiz);
      assert.equal(siblings.reduce((nodo, otro, n) => (sides[n] ? hash2(otro, nodo) : hash2(nodo, otro)), hoja), raiz);
    });
  }
});

test("los secretos salen de crypto.getRandomValues, y un número fuera del campo se tira de nuevo", () => {
  const tiradas = [new Uint8Array(32).fill(0xff), new Uint8Array(32).fill(1)];
  const azar = { getRandomValues: (b) => (b.set(tiradas.shift()), b) };
  assert.equal(randomNumber(azar), BigInt("0x" + "01".repeat(32)));
  assert.equal(tiradas.length, 0);
  assert.notEqual(randomNumber(), randomNumber());
});
