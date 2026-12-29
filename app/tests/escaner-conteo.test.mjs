import assert from "node:assert/strict";
import { test } from "node:test";
import { revocationTag } from "../src/lib/escaner-api.ts";
import { stationCount } from "../src/lib/escaner-conteo.ts";

test("la mesa cuenta solo la comida elegida, sin duplicar envíos ni contar bajas locales", () => {
  const id = "mesa:comidas";
  const station = { id, kind: "mesa", options: [{ id: "d", name: "Desayuno" }, { id: "a", name: "Almuerzo" }], revoked: [revocationTag(id, "baja")] };
  const passes = [{ id: "ana", redeemed: { d: "09:00" } }];
  const read = new Map([
    ["ana", { redeemed: { d: "09:00", a: "12:00" } }],
    ["bea", { redeemed: { a: "12:01" } }],
    ["baja", { redeemed: { a: "12:02" } }],
  ]);
  const count = (meal) => stationCount({ station, passes }, read, meal);
  assert.deepEqual(count(null), { kind: "handed", value: 1 });
  assert.deepEqual(count("a"), { kind: "handed", value: 2 });
  assert.deepEqual(count("d"), { kind: "handed", value: 1 });
  assert.deepEqual(count("otra"), { kind: "handed", value: 0 });
});
