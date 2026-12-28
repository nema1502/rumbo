import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getMetrics } = await import("../src/server/metricas.ts");
const { createStand, getStandReport } = await import("../src/server/stands.ts");
const { getPanelState } = await import("../src/server/panel.ts");
const { buildEventReportData } = await import("../src/server/informe.ts");
const { getLiveState } = await import("../src/server/vivo.ts");

test("la baja conserva la asistencia por hora y día, pero no habilita a participar del sorteo", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2025-03-01T23:30:00-04:00") });
  const repo = getRepo();
  const event = await repo.createEvent({ slug: "asistencia", name: "Evento", organizerName: "Grupo", place: "La Paz",
    startsAt: "2025-03-01T23:00:00-04:00", endsAt: "2025-03-02T02:00:00-04:00" });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "General", priceUsdc: 0 });
  const lunch = await repo.createBenefit({ eventId: event.id, name: "Mesa", kind: "lunch", stock: 1 });
  await repo.linkBenefit(ticket.id, lunch.id, 0);
  const stand = await createStand(event, { name: "Mesa", benefitId: lunch.id });
  const create = async () => (await paseDePrueba(repo, { event, ticket })).pass;
  const first = await create(), second = await create(), absent = await create(), pending = await create();
  await repo.updatePass(first.id, { status: "checked_in", checkedInAt: null, activatedAt: null });
  await repo.recordRedemption({ eventId: event.id, passId: first.id, benefitId: lunch.id });
  await repo.updatePass(pending.id, { status: "pending" });
  t.mock.timers.tick(3600000);
  await repo.updatePass(second.id, { status: "checked_in", checkedInAt: null, activatedAt: new Date().toISOString() });
  for (const pass of [first, second, absent]) await repo.revokePass(event.id, pass.id);
  t.mock.timers.tick(2 * 3600000);

  const panel = await getPanelState(event);
  const report = await buildEventReportData(event);
  const live = await getLiveState(event);
  const metrics = await getMetrics("2025-03-01", "2025-03-02");
  assert.deepEqual(report.arrivals, [{ hour: "23:00", count: 1 }, { hour: "00:00", count: 1 }]);
  assert.equal(report.verifiedAttendees, 2);
  assert.deepEqual(metrics.days.map((d) => d.checkedIn), [1, 1]);
  assert.deepEqual(metrics.attendance, [{ day: "2025-03-02", issued: 2, checkedIn: 2, ratio: 1 }]);
  for (const counts of [panel.counters, report, metrics.totals]) {
    assert.equal(counts.issued, 2);
    assert.equal(counts.checkedIn, 2);
    assert.equal(counts.pending, 1);
  }
  assert.equal(live.issued, 2);
  assert.equal(live.entered, 2);
  assert.equal(live.raffle.eligible, 0);
  assert.deepEqual(live.lunch, { granted: 2, delivered: 1 });
  assert.deepEqual(panel.counters.lunch, { granted: 2, redeemed: 1 });
  assert.equal(panel.benefits[0].remaining, 0);
  assert.equal(report.benefits[0].redeemed, 1);
  assert.equal(metrics.totals.redemptions, 1);
  assert.deepEqual((await getStandReport(stand.id)).benefit, { id: lunch.id, name: lunch.name, ...panel.counters.lunch });
});
