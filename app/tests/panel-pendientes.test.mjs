// "Pendientes de pago" solo para las entradas pagas: una credencial de entrada gratis que todavía no se terminó de
// preparar (una importación a medio mandar) no debe nada, y el panel la cuenta aparte. Sin red: la cadena es de mentira.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getPanelState, getSponsorReport } = await import("../src/server/panel.ts");

const repo = getRepo();

test("solo una lectura pendiente con error de reintento señala demora del servidor", async (t) => {
  const { rumboPass } = await import("../src/server/stellar.ts");
  t.mock.method(rumboPass, "info", async () => ({ capacity: 100, issued: 1 }));
  const d = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, d);
  const row = await repo.recordCheckIn({ eventId: d.event.id, passId: pass.id });
  const delayed = async () => (await getPanelState(d.event, repo)).syncDelayed;
  assert.equal(await delayed(), false);
  await repo.markCheckIn(row.id, { error: "timeout" });
  assert.equal(await delayed(), true);
  await repo.markCheckIn(row.id, { error: "NotAuthorized" });
  assert.equal(await delayed(), false);
  await repo.markCheckIn(row.id, { synced: true, error: null });
  assert.equal(await delayed(), false);
});

/** Un pase que quedó pendiente: sin cuenta y sin anotar en el contrato. */
async function pendiente(event, ticket, name) {
  const person = await repo.upsertPerson({ name, email: `${Math.random().toString(36).slice(2)}@example.com` });
  return repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: ticket.id, status: "pending" });
}

test("un pase pendiente de una entrada gratis no cae en la cuenta de pago: se cuenta como sin terminar de preparar", async () => {
  const d = await eventoDePrueba(repo);
  await pendiente(d.event, d.ticket, "Importada Gratis");
  const { counters } = await getPanelState(d.event, repo);
  assert.equal(counters.pendingPayment, 0);
  assert.equal(counters.pendingSetup, 1);
  assert.equal(counters.pending, 1, "el total de pendientes sigue igual");
});

test("una baja no libera cupo, una invitación no lo ocupa y solo un pendiente reservado lo ocupa", async () => {
  const event = await repo.createEvent({ slug: "cupo-panel", name: "Taller", organizerName: "Grupo", place: "Sucre", startsAt: "2027-02-01T09:00:00-04:00", capacity: 2 });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "General", priceUsdc: 0 });
  const staff = await repo.createTicketType({ eventId: event.id, name: "Equipo", credentialKind: "volunteer", priceUsdc: 0 });
  const { pass } = await paseDePrueba(repo, { event, ticket });
  await repo.revokePass(event.id, pass.id);
  const pending = await pendiente(event, ticket, "Pendiente");
  const counts = async () => {
    const { counters } = await getPanelState(event);
    return [counters.issued, counters.occupied, counters.capacity, counters.pending, await repo.eventFull(event)];
  };
  assert.deepEqual(await counts(), [0, 1, 2, 1, false]);
  await paseDePrueba(repo, { event, ticket: staff });
  assert.deepEqual(await counts(), [1, 1, 2, 1, false]);
  await repo.reserveIssue(pending, ticket.id, pending.personId);
  assert.deepEqual(await counts(), [1, 2, 2, 1, true]);
  const report = await getSponsorReport(event);
  assert.deepEqual([report.issued, report.occupied, report.capacity], [1, 2, 2]);
});

test("con una entrada paga y una gratis, cada pendiente va a su cuenta", async () => {
  const d = await eventoDePrueba(repo, { precio: 5 });
  const gratis = await repo.createTicketType({ eventId: d.event.id, name: "Gratis", priceUsdc: 0, contractId: "CPRUEBA" });
  await pendiente(d.event, d.ticket, "Debe Pagar");
  await pendiente(d.event, d.ticket, "Debe Pagar Dos");
  await pendiente(d.event, gratis, "Sin Preparar");
  const { counters } = await getPanelState(d.event, repo);
  assert.deepEqual([counters.pendingPayment, counters.pendingSetup, counters.pending], [2, 1, 3]);
});
