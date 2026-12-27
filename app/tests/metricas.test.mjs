import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_CHAIN = "stellar";
const { getMetrics } = await import("../src/server/metricas.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { getPanelState } = await import("../src/server/panel.ts");
const { createStand, recordVisit } = await import("../src/server/stands.ts");
const { freezeRaffleList } = await import("../src/server/vivo/lista-sorteo.ts");
const { recordRaffleWinner } = await import("../src/server/sorteo.ts");
const repo = getRepo();
const first = "2025-01-01", last = "2025-01-02";

async function fixture(slug, organizerId) {
  const event = await repo.createEvent({ slug, organizerId, name: "Evento", organizerName: "Grupo", place: "La Paz",
    startsAt: `${last}T09:00:00-04:00`, endsAt: `${last}T18:00:00-04:00`, published: true });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "General", priceUsdc: 0 });
  const lunch = await repo.createBenefit({ eventId: event.id, name: "Mesa", kind: "lunch", stock: 1 });
  await repo.linkBenefit(ticket.id, lunch.id, 0);
  await repo.createBenefit({ eventId: event.id, name: "Premio", kind: "prize", templateKey: "prize" });
  const { pass } = await paseDePrueba(repo, { event, ticket });
  await repo.updatePass(pass.id, { status: "checked_in" });
  const stand = await createStand(event, { name: "Stand" }, repo);
  await recordVisit({ standId: stand.id, passId: pass.id });
  await repo.recordRedemption({ eventId: event.id, passId: pass.id, benefitId: lunch.id });
  await freezeRaffleList(event);
  await freezeRaffleList(event);
  assert.ok((await recordRaffleWinner(repo, event, { code: pass.id, proofUrl: "https://example.com/prueba" })).ok);
  return { event, ticket, pass };
}

test("día de Bolivia, totales del panel, sin ensayo ni datos personales, y bajas retroactivas", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(`${last}T03:30:00Z`) });
  const owner = await repo.upsertOrganizer({ publicKey: "organiza", provider: "pollar" });
  await repo.upsertOrganizer({ publicKey: "sin-evento", provider: "pollar" });
  const { event, ticket, pass } = await fixture("real", owner.id);
  const demo = await fixture("ensayo", null);
  await getDb().run("UPDATE events SET counts_in_metrics = FALSE WHERE id = ?", [demo.event.id]);
  t.mock.timers.tick(30 * 60 * 1000);
  const run = await repo.createImportRun({ eventId: event.id, source: "csv", summary: {} });
  for (const status of ["active", "pending"]) {
    const person = await repo.upsertPerson({ name: status, email: `${status}@example.com` });
    await repo.createPass({ eventId: event.id, ticketTypeId: ticket.id, personId: person.id, status, importRunId: run.id });
  }
  const day1 = { organizers: 2, creators: 1, events: 1, published: 1, people: 1, issued: 1, selfRegistered: 1, imported: 0, pending: 0,
    checkedIn: 1, redemptions: 1, visits: 1, frozenLists: 2, prizes: 1, raffleEvents: 1 };
  const day2 = { organizers: 0, creators: 0, events: 0, published: 0, people: 2, issued: 1, selfRegistered: 0, imported: 1, pending: 1,
    checkedIn: 0, redemptions: 0, visits: 0, frozenLists: 0, prizes: 0, raffleEvents: 0 };
  assert.deepEqual((await getMetrics(first, first)).totals, day1);
  assert.deepEqual((await getMetrics(first, last)).attendance, []);
  t.mock.timers.tick(86400000);
  const { counters } = await getPanelState(event);
  assert.equal(counters.issued, 2);
  assert.deepEqual(await getMetrics(first, last), {
    timezone: "America/La_Paz", chain: "stellar", days: [{ day: first, ...day1 }, { day: last, ...day2 }],
    totals: { ...day1, people: 3, issued: counters.issued, imported: 1, pending: counters.pending, checkedIn: counters.checkedIn, redemptions: counters.lunch.redeemed },
    attendance: [{ day: last, issued: 2, checkedIn: 1, ratio: 0.5 }],
  });
  await repo.revokePass(event.id, pass.id);
  const panel = await getPanelState(event);
  assert.ok(panel.passes.find((p) => p.id === pass.id)?.revokedAt, "la baja queda visible para gestionar la lista");
  t.after(() => { process.env.RUMBO_CHAIN = "stellar"; });
  process.env.RUMBO_CHAIN = "solana";
  const after = await getMetrics(first, last);
  assert.equal(after.chain, "solana");
  assert.deepEqual(after.totals, { ...day2, organizers: 2, creators: 1, events: 1, published: 1, frozenLists: 2 });
  assert.deepEqual(after.attendance, [{ day: last, issued: 1, checkedIn: 0, ratio: 0 }]);
  const { issued, pending, checkedIn, redemptions } = after.totals;
  assert.deepEqual(panel.counters, {
    ...counters, issued, pending, checkedIn, lunch: { granted: 0, redeemed: redemptions }, prizes: { granted: 0, redeemed: 0 },
  });
  assert.equal(panel.benefits.find((b) => b.kind === "lunch").remaining, 0, "la baja no repone el almuerzo entregado");
  assert.equal(panel.ticketTypes[0].issued, issued);
  assert.equal(panel.ticketTypes[0].pending, pending);
});

test("una entrada sin hora usa la activación o, si también falta, la creación del pase", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2025-02-01T12:00:00Z") });
  const event = await repo.createEvent({ slug: "sin-hora", name: "Evento", organizerName: "Grupo", place: "La Paz", startsAt: "2025-02-02T09:00:00-04:00" });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "General", priceUsdc: 0 });
  for (const activatedAt of ["2025-02-02T12:00:00Z", null]) {
    const { pass } = await paseDePrueba(repo, { event, ticket });
    await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: null, activatedAt });
  }
  const { counters } = await getPanelState(event);
  assert.equal(counters.checkedIn, 2);
  const { days, totals } = await getMetrics("2025-02-01", "2025-02-02");
  assert.equal(totals.checkedIn, counters.checkedIn);
  assert.deepEqual(days.map((day) => day.checkedIn), [1, 1]);
});
