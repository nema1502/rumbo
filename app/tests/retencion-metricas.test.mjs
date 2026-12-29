import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getMetrics } = await import("../src/server/metricas.ts");
const { procesarEvento } = await import("../src/server/retencion/proceso.ts");
const { buildEventReportData } = await import("../src/server/informe.ts");
const { getSponsorReport } = await import("../src/server/panel.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
rumboPass.info = async () => ({ capacity: 0 });
const repo = getRepo();
const db = repo.db;

test("el borrado real y la foto del mes se confirman juntos sin perder cifras ni separar otros eventos", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-05T12:00Z") });
  process.env.RUMBO_RETENTION = "enabled";
  t.after(() => { delete process.env.RUMBO_RETENTION; });
  const a = await eventoDePrueba(repo);
  const { person, pass } = await paseDePrueba(repo, a);
  await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: new Date().toISOString() });
  const fin = Date.now();
  await db.run("UPDATE events SET ends_at = ? WHERE id = ?", [new Date(fin).toISOString(), a.event.id]);
  const otro = await paseDePrueba(repo, await eventoDePrueba(repo), { email: person.email });
  const original = await repo.getPassView(otro.pass.id);
  const run = dias => procesarEvento(a.event.id, { ahora: fin + dias * 86400000, enviar: async () => true });
  const cifras = async () => ({
    mes: await getMetrics("2026-01-01", "2026-01-31"),
    panel: await getSponsorReport(a.event),
    informe: await buildEventReportData(a.event),
  });
  const antes = await cifras();
  assert.equal(antes.mes.totals.people, 1);
  assert.equal(antes.mes.totals.checkedIn, 1);
  assert.equal((await run(89)).avisos, 1);
  const tx = db.transaction.bind(db);
  const falla = t.mock.method(db, "transaction", fn => tx(async conn => {
    await fn(conn);
    assert.ok(await conn.one("SELECT 1 FROM metric_days"));
    throw new Error("cancelar la confirmación");
  }));
  await assert.rejects(run(90), /cancelar la confirmación/);
  falla.mock.restore();
  assert.equal(await db.one("SELECT 1 FROM metric_days"), null);
  assert.equal((await repo.getPassView(pass.id)).person.email, person.email);
  assert.deepEqual(await cifras(), antes);
  assert.equal((await run(90)).borrados, 1);
  assert.ok(await db.one("SELECT 1 FROM metric_days"));
  assert.equal((await repo.getPassView(pass.id)).person.name, "");
  assert.deepEqual(await repo.getPassView(otro.pass.id), original);
  assert.deepEqual(await cifras(), antes);
  assert.equal((await run(91)).borrados, 0);
  assert.deepEqual(await cifras(), antes);
});
