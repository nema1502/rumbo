// El logo propio se achica en el navegador hasta que entra: lo que se manda pesa menos que el tope del servidor, y el
// servidor lo acepta por lo que es.
import assert from "node:assert/strict";
import { test } from "node:test";

const { ATTEMPTS, firstThatFits, fitted } = await import("../src/components/world/build/logo-file.ts");
const { LOGO_MAX_BYTES } = await import("../src/world/saving.ts");

/** Un navegador de mentira: cada intento pesa lo que diga `weigh`. */
function codificador(weigh) {
  const pedidos = [];
  const encode = async (attempt) => {
    pedidos.push(attempt);
    const size = weigh(attempt);
    return size === null ? null : { size, attempt };
  };
  return { encode, pedidos };
}

test("se queda con el primero que entra: el más grande y con mejor calidad", async () => {
  const liviano = codificador(() => 8_000);
  assert.deepEqual((await firstThatFits(liviano.encode)).attempt, ATTEMPTS[0]);
  assert.equal(liviano.pedidos.length, 1);

  const foto = codificador(({ side, type }) => (type === "image/png" ? side * 900 : side * 220));
  const elegida = await firstThatFits(foto.encode);
  assert.ok(elegida.size <= LOGO_MAX_BYTES);
  assert.equal(elegida.attempt.side, 144, "256 y 192 no entraban");
});

test("si el navegador no sabe escribir WebP, prueba con PNG antes de achicar más", async () => {
  const { encode } = codificador(({ type }) => (type === "image/webp" ? null : 20_000));
  assert.deepEqual((await firstThatFits(encode)).attempt, { side: 256, type: "image/png" });
});

test("si nada entra, no hay logo: nunca se manda uno pasado del tope", async () => {
  assert.equal(await firstThatFits(codificador(() => LOGO_MAX_BYTES + 1).encode), null);
  assert.equal((await firstThatFits(codificador(() => LOGO_MAX_BYTES).encode)).size, LOGO_MAX_BYTES, "justo en el tope entra");
});

test("se achica sin deformar, no se agranda, y un dibujo que no dice cuánto mide igual sale", () => {
  assert.deepEqual(fitted(1200, 300, 256), { width: 256, height: 64 });
  assert.deepEqual(fitted(300, 1200, 256), { width: 64, height: 256 });
  assert.deepEqual(fitted(80, 40, 256), { width: 80, height: 40 });
  assert.deepEqual(fitted(4000, 3, 256), { width: 256, height: 1 });
  assert.deepEqual(fitted(0, 0, 256), { width: 256, height: 256 });
});
