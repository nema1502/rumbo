import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
const { addAtDoor } = await import("../src/server/puerta.ts");
const { prepareImport, parseGuests, activateBatch } = await import("../src/server/kit/importar.ts");
const { rumboPass, ContractError } = await import("../src/server/stellar.ts");
const repo = getRepo();
const accounts = { kind: "dev", getOrCreateForPerson: async (id) => `G${id}`, authSigner: async () => ({}) };
const mailer = { kind: "dev", send: async () => ({ id: "1" }) };
globalThis.__rumboAccounts = accounts;
globalThis.__rumboMailer = mailer;
let llamadas = 0;
rumboPass.register = async (contract) => {
  llamadas++;
  if (contract === "CLLENO") throw new ContractError("SoldOut", 3);
  await new Promise((resolve) => setTimeout(resolve, 15));
  return { number: llamadas, hash: `h${llamadas}` };
};

async function datos(capacity) {
  const d = await eventoDePrueba(repo);
  const event = await repo.updateEvent(d.event.id, { capacity });
  const otra = await repo.createTicketType({ eventId: event.id, name: "Otra", contractId: "COTRA" });
  const persona = (id) => ({ name: `Persona ${id}`, email: `${event.slug}-${id}@example.org`, lang: "es", clientKey: `${event.slug}-${id}` });
  const pedir = (id, tipo = d.ticket) => registerForEvent({ slug: event.slug, ticketTypeId: tipo.id, ...persona(id) });
  return { event, otra, persona, pedir, ticket: d.ticket };
}

test("dos lugares entre dos contratos, ni el reintento ni la puerta crean un tercero", async () => {
  const { event, otra, persona, pedir } = await datos(2);
  const a = await pedir(1);
  assert.equal(a.kind, "created");
  await repo.updatePass(a.pass.id, { status: "checked_in" });
  assert.equal((await pedir(2, otra)).kind, "created");
  assert.equal((await pedir(1, otra)).kind, "existing");
  const antes = llamadas;
  assert.equal((await pedir(3)).reason, "sold_out");
  await repo.revokePass(event.id, a.pass.id);
  assert.equal((await addAtDoor(repo, event, persona(4))).reason, "sold_out");
  assert.equal(llamadas, antes);
});

for (const distinta of [false, true]) test(`último lugar simultáneo, entradas ${distinta ? "distintas" : "iguales"}`, async () => {
  const { pedir, otra, event } = await datos(1);
  const antes = llamadas;
  const resultados = await Promise.all([pedir(1), pedir(2, distinta ? otra : undefined)]);
  assert.deepEqual(resultados.map((r) => r.reason ?? r.kind).sort(), ["created", "sold_out"]);
  assert.equal(llamadas - antes, 1);
  assert.equal((await repo.listPasses(event.id)).filter((p) => p.status !== "pending").length, 1);
});

test("un contrato lleno no reserva lugar; se puede reintentar con otra entrada", async () => {
  const { event, pedir } = await datos(1);
  const llena = await repo.createTicketType({ eventId: event.id, name: "Llena", contractId: "CLLENO" });
  assert.equal((await pedir(1, llena)).reason, "sold_out");
  assert.equal((await pedir(1)).kind, "created");
  assert.equal((await pedir(2)).reason, "sold_out");
});

test("la lista pendiente no bloquea la puerta; equipo aparte, asistentes sin lugar quedan pendientes", async () => {
  const { event, ticket, persona } = await datos(1);
  const mapping = {};
  for (const credentialKind of ["speaker", "volunteer"]) {
    mapping[credentialKind] = (await repo.createTicketType({ eventId: event.id, name: credentialKind, credentialKind, contractId: `C${credentialKind}` })).id;
  }
  const rows = parseGuests("name,email,ticket_name\nEva Uno,eva@example.org,speaker\nAna Dos,ana@example.org,volunteer\nPedro Tres,pedro@example.org,general");
  const { run } = await prepareImport(repo, event, rows, { mapping, statuses: ["approved"], defaultTypeId: ticket.id });
  assert.equal((await addAtDoor(repo, event, persona(1))).kind, "added");
  const deps = { accounts, mailer, chain: rumboPass, lang: "es" };
  const result = await activateBatch(repo, event, run.id, 5, deps);
  assert.deepEqual([result.activated, result.failed], [2, 1]);
  assert.deepEqual(Object.values((await repo.getImportRun(run.id)).summary.failedWhy), ["sold_out"]);
  assert.equal((await activateBatch(repo, event, run.id, 5, deps)).activated, 0);
});

test("incluso sin el turno de red, dos activaciones no pueden confirmar el mismo lugar", async () => {
  const { event, ticket, otra, persona } = await datos(1);
  const pases = await Promise.all([ticket, otra].map(async (tipo, i) => {
    const person = await repo.upsertPerson(persona(i));
    return repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: tipo.id });
  }));
  const results = await Promise.all(pases.map((p) => repo.admitPass(p, { status: "active" })));
  assert.deepEqual(results.map((r) => r.status ?? r).sort(), ["active", "sold_out"]);
});

test("una lista y una inscripción pública compiten por el mismo último lugar", async () => {
  const { event, ticket, pedir, otra } = await datos(1);
  const rows = parseGuests("name,email\nMaría Lista,lista@example.org");
  const { run } = await prepareImport(repo, event, rows, { mapping: {}, statuses: ["approved"], defaultTypeId: ticket.id });
  const antes = llamadas;
  const [batch, directa] = await Promise.all([
    activateBatch(repo, event, run.id, 5, { accounts, mailer, chain: rumboPass, lang: "es" }),
    pedir(1, otra),
  ]);
  assert.equal(batch.activated + Number(directa.kind === "created"), 1);
  assert.equal(llamadas, antes + 1);
  if (batch.activated) assert.equal(directa.reason, "sold_out");
  else assert.deepEqual(Object.values((await repo.getImportRun(run.id)).summary.failedWhy), ["sold_out"]);
});
