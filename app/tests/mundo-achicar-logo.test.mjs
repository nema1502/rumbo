// El logo propio se achica en el navegador hasta que entra: lo que se manda pesa menos que el tope del servidor, el servidor
// lo acepta por lo que es, y es de un tipo que la imagen de compartir sabe dibujar. Y la isla se tiñe de su color.
import assert from "node:assert/strict";
import { test } from "node:test";

const { ATTEMPTS, firstThatFits, fitted, isOpaque } = await import("../src/components/world/build/logo-file.ts");
const { accentOf } = await import("../src/components/world/build/logo-color.ts");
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

test("un logo de los de siempre sale en PNG, entero, al primer intento", async () => {
  const liviano = codificador(() => 8_000);
  assert.deepEqual((await firstThatFits(liviano.encode)).attempt, { side: 256, type: "image/png" });
  assert.equal(liviano.pedidos.length, 1);
});

test("una foto no entra en PNG: va en JPG, del mismo tamaño, antes de achicarla", async () => {
  const foto = codificador(({ side, type, quality }) => (type === "image/png" ? side * 900 : side * 180 * quality));
  const elegida = await firstThatFits(foto.encode);
  assert.ok(elegida.size <= LOGO_MAX_BYTES);
  assert.deepEqual([elegida.attempt.side, elegida.attempt.type], [256, "image/jpeg"], "antes baja la calidad que el tamaño");
});

test("uno con transparencia nunca va en JPG, que le pondría un cuadrado atrás: se achica hasta que entra", async () => {
  const { encode } = codificador(({ side, type }) => (type === "image/jpeg" ? null : side * 300));
  assert.deepEqual((await firstThatFits(encode)).attempt, { side: 104, type: "image/png" });
  const borde = new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 254]);
  assert.equal(isOpaque(borde), false);
  assert.equal(isOpaque(borde.subarray(0, 4)), true);
});

test("si nada entra, no hay logo: nunca se manda uno pasado del tope", async () => {
  assert.equal(await firstThatFits(codificador(() => LOGO_MAX_BYTES + 1).encode), null);
  assert.equal((await firstThatFits(codificador(() => LOGO_MAX_BYTES).encode)).size, LOGO_MAX_BYTES, "justo en el tope entra");
  const peorPng = ({ side }) => side * side * 4;
  assert.ok(ATTEMPTS.some((attempt) => peorPng(attempt) <= LOGO_MAX_BYTES), "el más chico entra siempre, tenga lo que tenga");
});

test("se achica sin deformar, no se agranda, y un dibujo que no dice cuánto mide igual sale", () => {
  assert.deepEqual(fitted(1200, 300, 256), { width: 256, height: 64 });
  assert.deepEqual(fitted(300, 1200, 256), { width: 64, height: 256 });
  assert.deepEqual(fitted(80, 40, 256), { width: 80, height: 40 });
  assert.deepEqual(fitted(4000, 3, 256), { width: 256, height: 1 });
  assert.deepEqual(fitted(0, 0, 256), { width: 256, height: 256 });
});

// ---------- El color ----------

/** Una imagen con tantos puntos de cada color. Cada uno va como "rrggbb", con su opacidad si no es entera. */
const imagen = (colores) => new Uint8ClampedArray(colores.flatMap(([hex, cuantos, opacidad = 255]) => Array(cuantos).fill([...Buffer.from(hex, "hex"), opacidad]).flat()));

test("la isla toma el color del logo: el que más hay, sin contar el fondo", () => {
  const casos = { "e2001a": "orange", "ffcc00": "yellow", "0aa14b": "green", "0057b8": "blue", "6d28d9": "violet", "ec008c": "pink" };
  for (const [hex, accent] of Object.entries(casos)) assert.equal(accentOf(imagen([["ffffff", 90], ["111111", 20], [hex, 12]])), accent, hex);
  assert.equal(accentOf(imagen([["0057b8", 10], ["ffcc00", 40]])), "yellow");
  assert.equal(accentOf(imagen([["0057b8", 10], ["ffcc00", 40, 0]])), "blue", "lo transparente no se ve");
});

test("un logo blanco, negro o gris no tiñe nada, y una mancha de color tampoco", () => {
  assert.equal(accentOf(imagen([["ffffff", 50], ["000000", 50], ["7a7d80", 50]])), null);
  assert.equal(accentOf(imagen([["ffffff", 990], ["e2001a", 3]])), null);
  assert.equal(accentOf(new Uint8ClampedArray()), null);
});
