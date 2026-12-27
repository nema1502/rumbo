// El plan de pnpm fair: siempre el mismo, todos los stands venden, hay centavos que podrían perderse, y cada cuenta se puede
// cobrar. Los stands son inventados.
import assert from "node:assert/strict";
import { test } from "node:test";

const { BOOTHS, FAIR_NAME, salesPlan } = await import("../scripts/lib/fair-data.mjs");
const { MAX_PRODUCTS, PRODUCT_NAME_MAX, isChargeAmount } = await import("../src/lib/cobros/reglas.ts");

test("la feria de prueba sale siempre igual, y cada venta se puede cobrar", () => {
  const plan = salesPlan(60, 20);
  assert.deepEqual(plan, salesPlan(60, 20));
  assert.deepEqual(new Set(plan.map((s) => s.booth)).size, BOOTHS.length, "todos los stands venden");
  assert.deepEqual(new Set(plan.map((s) => s.buyer)).size, 20, "y todas las personas compran");
  for (const { booth, lines, looseCents, cents } of plan) {
    const { products } = BOOTHS[booth];
    assert.ok(isChargeAmount(cents));
    assert.equal(new Set(lines.map((l) => l.product)).size, lines.length, "cada cosa en una sola línea");
    assert.equal(lines.reduce((sum, { product, qty }) => sum + products[product][1] * qty, looseCents), cents);
  }
  assert.ok(plan.some((s) => s.cents % 10 !== 0), "hay centavos sueltos: son los que se pierden si algo redondea");
  assert.equal(salesPlan(BOOTHS.length, 20).length, BOOTHS.length);
});

test("sus stands entran en la app, y el evento dice que es inventado", () => {
  for (const { products } of BOOTHS) {
    assert.ok(products.length <= MAX_PRODUCTS);
    for (const [name, cents] of products) assert.ok(name.length <= PRODUCT_NAME_MAX && isChargeAmount(cents), name);
  }
  assert.match(FAIR_NAME, /invented/);
});
