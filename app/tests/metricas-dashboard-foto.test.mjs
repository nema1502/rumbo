import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { dashboard, getMetrics } = await import("../src/server/metricas.ts");
const { guardarDias, prepararSeparacion } = await import("../src/server/metricas-foto.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");

test("el panel conserva las personas de ambos períodos tras separar un pase borrado", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2025-02-01T12:00:00Z") });
  const repo = getRepo();
  const a = await eventoDePrueba(repo), b = await eventoDePrueba(repo);
  const { person, pass } = await paseDePrueba(repo, a);
  t.mock.timers.tick(8 * 86400000);
  await repo.createPass({ eventId: b.event.id, ticketTypeId: b.ticket.id, personId: person.id, status: "active" });
  await paseDePrueba(repo, b);
  t.mock.timers.tick(5 * 86400000);
  const before = await dashboard("7");
  assert.deepEqual([before.previous.people, before.totals.people], [1, 1]);
  const anonymous = await repo.upsertPerson({ name: "", email: "anon@example.com" });
  await getDb().transaction(async tx => {
    await guardarDias(tx, Date.now());
    await prepararSeparacion(tx, pass.id);
    await tx.run("UPDATE passes SET person_id = ? WHERE id = ?", [anonymous.id, pass.id]);
  });
  const after = await dashboard("7");
  assert.deepEqual(after, before);
  const metrics = await getMetrics("2025-02-08", "2025-02-14");
  assert.deepEqual(after.days.map(d => d.people), metrics.days.map(d => d.people));
  assert.equal(after.totals.people, metrics.totals.people);
});
