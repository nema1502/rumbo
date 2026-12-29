import test from "node:test";
import assert from "node:assert/strict";
import { crearFiltroDeRelecturas } from "../src/lib/escaner-relectura.ts";

test("la cámara silencia el mismo pase por 15 s solo tras verde o amarillo", () => {
  const filtro = crearFiltroDeRelecturas();
  filtro.registrar("pase-A", "ok", true, 0);
  assert.equal(filtro.ignorar("pase-A", true, 5_000), true);
  assert.equal(filtro.ignorar("pase-B", true, 5_000), false);
  filtro.registrar("pase-B", "already", true, 5_000);
  assert.equal(filtro.ignorar("pase-A", true, 14_999), true);
  assert.equal(filtro.ignorar("pase-A", true, 15_000), false);
  assert.equal(filtro.ignorar("pase-B", true, 15_000), true);
  assert.equal(filtro.ignorar("pase-B", true, 20_000), false);

  filtro.registrar("pase-C", "no", true, 20_000);
  assert.equal(filtro.ignorar("pase-C", true, 20_500), false);
  filtro.registrar("pase-D", "ok", false, 20_000);
  assert.equal(filtro.ignorar("pase-D", true, 20_500), false);
  filtro.registrar("pase-E", "ok", true, 20_000);
  assert.equal(filtro.ignorar("pase-E", false, 20_500), false);
});

test("la impresa no calla al celular del mismo pase, que es el que cuenta; el celular sí calla a la impresa", () => {
  const filtro = crearFiltroDeRelecturas();
  filtro.registrar("pase-A", "ok", true, 0, "impresa", true);
  assert.equal(filtro.ignorar("pase-A", true, 4_000, "impresa"), true, "la misma impresa, que sigue delante");
  assert.equal(filtro.ignorar("pase-A", true, 4_000, "firmado"), false);
  filtro.registrar("pase-A", "already", true, 4_000, "firmado");
  for (const qr of ["impresa", "celular", "firmado"]) {
    assert.equal(filtro.ignorar("pase-A", true, 18_999, qr), true);
    assert.equal(filtro.ignorar("pase-A", true, 19_000, qr), false);
  }
});

test("al celular que la puerta pidió se le esperan cuatro segundos la firma, desde que se lo ve; y si no llega, el firmado no queda callado", () => {
  const filtro = crearFiltroDeRelecturas();
  const ve = (qr, segundos) => !filtro.ignorar("pase-A", true, segundos * 1000, qr);
  filtro.registrar("pase-A", "ok", true, 0, "impresa", true);
  // Otra persona pasa en el medio, y los quince segundos de la primera se cumplen.
  filtro.registrar("pase-B", "ok", true, 20_000);
  assert.deepEqual([30, 32, 33.9, 34].map((s) => ve("celular", s)), [false, false, false, true]);
  assert.equal(ve("firmado", 31), true, "si la firma llega en el medio, se lee enseguida");
  filtro.registrar("pase-A", "already", true, 34_000, "celular", true);
  assert.deepEqual(["celular", "impresa", "firmado"].map((qr) => ve(qr, 48.9)), [false, false, true]);
  assert.equal(ve("celular", 49), true);
  // Horas después, otro vistazo sin la firma: se la vuelve a esperar.
  filtro.registrar("pase-A", "already", true, 60_000, "impresa", true);
  assert.deepEqual([70, 9000, 9003, 9004].map((s) => ve("celular", s)), [false, false, false, true]);
});

test("si releer no cuenta, la impresa calla quince segundos a todos los QR de ese pase", () => {
  const filtro = crearFiltroDeRelecturas();
  filtro.registrar("pase-A", "ok", true, 0, "impresa");
  for (const qr of ["impresa", "celular"]) assert.deepEqual([5_000, 14_999, 15_000].map((ahora) => filtro.ignorar("pase-A", true, ahora, qr)), [true, true, false]);
});
