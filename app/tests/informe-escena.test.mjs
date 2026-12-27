// El informe para quien auspicia, por dentro: qué tres cosas van con la gente que entró, y cuántas luces se prenden. Sin red y sin
// dibujar nada.
import assert from "node:assert/strict";
import { test } from "node:test";

const { lightGrid, peoplePerLight, reportFacts } = await import("../src/components/report/report-view.ts");

const beneficio = (id, redeemed, granted = 100) => ({ id, name: id, granted, redeemed });
const NADA = { benefits: [], headlineId: null, paid: 0, returned: 0, standVisits: 0, repeats: 0 };
const cuales = (facts) => facts.map((f) => (f.kind === "benefit" ? `${f.id} ${f.value}/${f.of}` : `${f.kind} ${f.value}`));

test("van hasta tres cosas, siempre en el mismo orden, y ninguna en cero", () => {
  assert.deepEqual(reportFacts(NADA), []);
  assert.deepEqual(cuales(reportFacts({ ...NADA, benefits: [beneficio("polera", 9, 32), beneficio("almuerzo", 0, 0)], headlineId: "polera", paid: 9, repeats: 1 })), ["polera 9/32", "paid 9", "repeats 1"]);
  assert.deepEqual(cuales(reportFacts({ ...NADA, paid: 35, returned: 14 })), ["paid 35", "returned 14"], "un taller sin nada para retirar");
  assert.equal(reportFacts({ benefits: [beneficio("a", 1), beneficio("b", 2)], headlineId: "a", paid: 1, returned: 1, standVisits: 1, repeats: 1 }).length, 3);
});

test("entra una de cada cosa antes de que se repita alguna, y el beneficio que abre el informe va primero", () => {
  const benefits = [beneficio("polera", 96), beneficio("almuerzo", 70), beneficio("café", 118)];
  assert.deepEqual(cuales(reportFacts({ ...NADA, benefits, headlineId: "almuerzo", standVisits: 193, repeats: 4 })), ["almuerzo 70/100", "stands 193", "repeats 4"]);
  assert.deepEqual(cuales(reportFacts({ ...NADA, benefits, headlineId: "almuerzo", repeats: 4 })), ["almuerzo 70/100", "café 118/100", "repeats 4"]);
  assert.deepEqual(cuales(reportFacts({ ...NADA, benefits, headlineId: "almuerzo" })), ["almuerzo 70/100", "café 118/100", "polera 96/100"]);
  assert.deepEqual(benefits.map((b) => b.id), ["polera", "almuerzo", "café"], "no desordena lo que le pasan");
});

const LUGAR = { width: 350, height: 196, most: 39 };

test("una luz por persona, prendida si vino, en filas que se cuentan de un vistazo", () => {
  assert.equal(lightGrid(0, 0, LUGAR), null);
  const taller = lightGrid(49, 35, LUGAR);
  assert.deepEqual([taller.columns, taller.rows, taller.total, taller.lit], [10, 5, 49, 35]);
  for (let inscriptas = 1; inscriptas <= 1200; inscriptas++) {
    const luces = lightGrid(inscriptas, inscriptas, LUGAR);
    assert.equal(luces.columns % 5, 0, `${inscriptas}: ${luces.columns} por fila`);
    assert.ok(luces.rows * luces.pitch <= LUGAR.height && luces.pitch <= LUGAR.most, `${inscriptas}: no entran`);
    assert.deepEqual([luces.total, luces.lit, peoplePerLight(inscriptas)], [inscriptas, inscriptas, 1]);
  }
});

test("con miles, cada luz vale por varias personas y no miente en las puntas", () => {
  const luces = (vinieron) => lightGrid(5000, vinieron, LUGAR);
  assert.deepEqual([0, 1, 4999, 5000].map((n) => luces(n).lit), [0, 1, 999, 1000]);
  assert.equal(peoplePerLight(5000), 5);
});
