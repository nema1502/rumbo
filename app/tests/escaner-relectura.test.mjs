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
  filtro.registrar("pase-A", "ok", true, 0, true);
  assert.equal(filtro.ignorar("pase-A", true, 4_000), true, "la misma impresa, que sigue delante");
  assert.equal(filtro.ignorar("pase-A", true, 4_000, true), false);
  filtro.registrar("pase-A", "already", true, 4_000);
  for (const cuenta of [true, false]) {
    assert.equal(filtro.ignorar("pase-A", true, 18_999, cuenta), true);
    assert.equal(filtro.ignorar("pase-A", true, 19_000, cuenta), false);
  }
});
