import assert from "node:assert/strict";
import { test } from "node:test";
import { MOTOR, entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
const { addAtDoor } = await import("../src/server/puerta.ts");
const { prepareImport, parseGuests, activateBatch } = await import("../src/server/kit/importar.ts");
const { closeDb } = await import("../src/server/base/index.ts");
const { TurnTimeout } = await import("../src/server/compartido.ts");
const { rumboPass, ContractError, trackIssuance } = await import("../src/server/stellar.ts");
let repo = getRepo();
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

test("muchas personas a la vez: van juntas a la red, y el cupo no se pasa", async (t) => {
  const LUGARES = 8;
  const { event, pedir } = await datos(LUGARES);
  let enCamino = 0;
  let maximo = 0;
  // La red no contesta hasta tener a todas en camino. Con una fila eso no pasa nunca: el tope hace que la prueba falle en vez de colgarse.
  const llegaronTodas = Promise.withResolvers();
  const tope = setTimeout(llegaronTodas.resolve, 3_000);
  t.mock.method(rumboPass, "register", async () => {
    maximo = Math.max(maximo, ++enCamino);
    if (enCamino === LUGARES) llegaronTodas.resolve();
    await llegaronTodas.promise;
    enCamino--;
    return { hash: `h${++llamadas}`, number: llamadas };
  });
  const resultados = await Promise.all(Array.from({ length: 12 }, (_, i) => pedir(i)));
  clearTimeout(tope);
  assert.equal(maximo, LUGARES, "ninguna espera a otra persona");
  const contar = (que) => resultados.filter((r) => (r.reason ?? r.kind) === que).length;
  assert.deepEqual([contar("created"), contar("sold_out")], [LUGARES, 4]);
  assert.equal((await repo.listPasses(event.id)).filter((p) => p.status === "active").length, LUGARES);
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

test("incluso sin el turno de red, dos reservas no pueden tomar el mismo lugar", async () => {
  const { event, ticket, otra, persona } = await datos(1);
  const pases = await Promise.all([ticket, otra].map(async (tipo, i) => {
    const person = await repo.upsertPerson(persona(i));
    return repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: tipo.id });
  }));
  const results = await Promise.all(pases.map((p) => repo.reserveIssue(p, p.ticketTypeId, p.personId)));
  assert.deepEqual(results.map((r) => r.id ? "reserved" : r).sort(), ["reserved", "sold_out"]);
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

test("un segundo pedido del mismo correo no cambia la entrada mientras se emite", async (t) => {
  const { event, ticket, otra, pedir } = await datos(1);
  const started = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const enviados = [];
  t.mock.method(rumboPass, "register", async (contract) => {
    enviados.push(contract);
    started.resolve();
    await resume.promise;
    return { hash: "ok", number: 1 };
  });
  const a = pedir(1);
  await started.promise;
  const b = pedir(1, otra);
  await Promise.race([b, new Promise((resolve) => setTimeout(resolve, 500))]);
  const [pendiente] = await repo.listPasses(event.id);
  resume.resolve();
  const [primera, segunda] = await Promise.all([a, b]);
  assert.deepEqual(enviados, [ticket.contractId]);
  assert.equal(pendiente.ticketTypeId, ticket.id);
  assert.equal(primera.kind, "created");
  assert.notEqual(segunda.kind, "created");
});

test("timeout después de emitir: otro contrato no toma el lugar y el reintento recupera sin reenviar", async (t) => {
  const { event, ticket, otra, pedir } = await datos(1);
  const enviados = [];
  t.mock.method(rumboPass, "register", async (contract, account) => {
    enviados.push([contract, account]);
    if (contract === ticket.contractId) throw new Error("timeout después de emitir");
    return { hash: "otro", number: 1 };
  });
  t.mock.method(rumboPass, "status", async (contract, account) => {
    assert.deepEqual([contract, account], enviados[0]);
    return { has_pass: true, number: 7 };
  });
  assert.equal((await pedir(1)).reason, "network");
  if (MOTOR === "sqlite") {
    await closeDb();
    repo = getRepo();
  }
  assert.equal((await pedir(1, otra)).reason, "ticket_mismatch");
  const b = await pedir(2, otra);
  const retry = await pedir(1);
  assert.deepEqual([b.reason, retry.kind, retry.chainNumber, enviados.length], ["sold_out", "created", 7, 1]);
  assert.equal((await repo.listPasses(event.id)).filter((p) => p.status === "active").length, 1);
});

test("un error previo al envío no deja una reserva huérfana", async (t) => {
  const { pedir, otra, ticket } = await datos(1);
  t.mock.method(rumboPass, "register", async (contract) => trackIssuance(async (hooks) => {
    if (contract === ticket.contractId) throw new Error("no se pudo simular");
    await hooks.onSubmitted("h");
    return { hash: "h", number: 1 };
  }));
  assert.equal((await pedir(1)).reason, "network");
  assert.equal((await pedir(2, otra)).kind, "created");
});

test("quien no llega a su turno para mandar no deja una reserva: no mandó nada", async (t) => {
  const { pedir, otra, ticket } = await datos(1);
  t.mock.method(rumboPass, "register", async (contract) => {
    if (contract === ticket.contractId) throw new TurnTimeout(`solana-type:${contract}`, 120_000);
    return { hash: "h", number: 1 };
  });
  assert.equal((await pedir(1)).reason, "network");
  assert.equal((await pedir(2, otra)).kind, "created");
});

test("una segunda lista no mueve un envío incierto de su tipo ni de su tanda", async () => {
  const { event, ticket, otra, pedir } = await datos(1);
  const rows = parseGuests("name,email\nVera Lista,vera@example.org");
  const importar = (tipo) => prepareImport(repo, event, rows, { mapping: {}, statuses: ["approved"], defaultTypeId: tipo.id });
  const { run } = await importar(ticket);
  let envios = 0;
  let visible = false;
  const chain = {
    register: async () => { envios++; throw new ContractError("timeout", null); },
    status: async () => ({ has_pass: visible, number: visible ? 3 : 0 }),
  };
  const activar = () => activateBatch(repo, event, run.id, 5, { accounts, mailer, chain, lang: "es" });
  assert.equal((await activar()).failed, 1);
  assert.equal((await activar()).failed, 1);
  assert.equal((await importar(otra)).summary.alreadyHere, 1);
  assert.equal((await pedir(1, otra)).reason, "sold_out");
  visible = true;
  assert.equal((await activar()).activated, 1);
  assert.equal(envios, 1);
  const [pass] = await repo.listPassesByImportRun(run.id);
  assert.deepEqual([pass.ticketTypeId, pass.chainNumber], [ticket.id, 3]);
});

test("una emisión incierta aún invisible no se reenvía ni pierde el lugar por otra simulación", async (t) => {
  const { pedir, ticket, otra } = await datos(1);
  let visible = false;
  let intentos = 0;
  t.mock.method(rumboPass, "register", async (contract) => trackIssuance(async (hooks) => {
    if (contract !== ticket.contractId) return { hash: "otro", number: 1 };
    if (++intentos > 1) throw new Error("la segunda simulación falló antes de enviar");
    await hooks.onSubmitted("original");
    throw new Error("respuesta perdida");
  }));
  t.mock.method(rumboPass, "status", async () => ({ has_pass: visible, number: visible ? 8 : 0 }));
  assert.equal((await pedir(1)).reason, "network");
  assert.equal((await pedir(1)).reason, "network");
  const b = await pedir(2, otra);
  visible = true;
  const a = await pedir(1);
  assert.deepEqual([intentos, b.reason, a.kind, a.chainNumber], [1, "sold_out", "created", 8]);
});
