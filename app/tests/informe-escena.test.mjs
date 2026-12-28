// El informe para quien auspicia, por dentro: qué tres cosas van con la gente que entró. Sin red y sin dibujar nada. La foto de la gente
// es la de la página del auspicio, y se prueba con ella (auspicio-escena.test.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";

const { reportFacts } = await import("../src/components/report/report-view.ts");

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
