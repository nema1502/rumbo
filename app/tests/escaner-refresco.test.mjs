import assert from "node:assert/strict";
import { test } from "node:test";
import { READ_REFRESH_MIN_GAP_MS, readRefreshGate } from "../src/lib/escaner-refresco.ts";

// El freno de la foto fresca que pide una lectura en el escáner, con un reloj de mentira.
function reloj() {
  let t = 1_000_000;
  return { now: () => t, avanzar: (ms) => { t += ms; } };
}

test("mientras hay un pedido en vuelo para el puesto no sale otro", async () => {
  const r = reloj();
  const freno = readRefreshGate(READ_REFRESH_MIN_GAP_MS, r.now);
  let llamadas = 0, soltar;
  const primero = freno.run("mesa", () => { llamadas++; return new Promise((resolve) => { soltar = resolve; }); });
  r.avanzar(READ_REFRESH_MIN_GAP_MS * 3);
  assert.equal(await freno.run("mesa", async () => { llamadas++; return "otro"; }), null);
  soltar("foto");
  assert.equal(await primero, "foto");
  assert.equal(llamadas, 1);
});

test("no se repite hasta que pasa el intervalo desde que terminó el anterior", async () => {
  const r = reloj();
  const freno = readRefreshGate(READ_REFRESH_MIN_GAP_MS, r.now);
  let llamadas = 0;
  const pedir = () => freno.run("mesa", async () => ++llamadas);
  assert.equal(await pedir(), 1);
  r.avanzar(READ_REFRESH_MIN_GAP_MS - 1);
  assert.equal(await pedir(), null);
  r.avanzar(1);
  assert.equal(await pedir(), 2);
  assert.equal(llamadas, 2);
});

test("un pedido que falla deja pasar el error, libera el puesto y también cuenta para el intervalo", async () => {
  const r = reloj();
  const freno = readRefreshGate(READ_REFRESH_MIN_GAP_MS, r.now);
  await assert.rejects(freno.run("mesa", async () => { throw new Error("timeout"); }), /timeout/);
  let llamadas = 0;
  assert.equal(await freno.run("mesa", async () => ++llamadas), null);
  r.avanzar(READ_REFRESH_MIN_GAP_MS);
  assert.equal(await freno.run("mesa", async () => ++llamadas), 1);
});

test("cada puesto tiene su propio freno", async () => {
  const r = reloj();
  const freno = readRefreshGate(READ_REFRESH_MIN_GAP_MS, r.now);
  assert.equal(await freno.run("evento:desayuno", async () => "a"), "a");
  assert.equal(await freno.run("evento:almuerzo", async () => "b"), "b");
  assert.equal(await freno.run("evento:desayuno", async () => "c"), null);
});

test("el intervalo es de unos segundos: más que la espera de un pedido y que la vuelta de la puerta", async () => {
  const { READ_REFRESH_TIMEOUT_MS } = await import("../src/lib/http.ts");
  assert.ok(READ_REFRESH_MIN_GAP_MS >= READ_REFRESH_TIMEOUT_MS);
  assert.ok(READ_REFRESH_MIN_GAP_MS <= 10_000);
});
