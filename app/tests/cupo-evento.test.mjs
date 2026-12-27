import assert from "node:assert/strict";
import { test } from "node:test";
import { MOTOR, capturarConsola, entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo, ISSUE_EXPIRES_MS } = await import("../src/server/repo.ts");
const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
const { addAtDoor } = await import("../src/server/puerta.ts");
const { prepareImport, parseGuests, activateBatch } = await import("../src/server/kit/importar.ts");
const { refreshFromChain } = await import("../src/server/panel.ts");
const { forgetContractCapacities, soldOutTickets } = await import("../src/server/evento/cupo.ts");
const { closeDb, getDb } = await import("../src/server/base/index.ts");
const { LeaseLost, TurnTimeout } = await import("../src/server/compartido.ts");
const { rumboPass, ContractError, SubmissionRejected, trackIssuance } = await import("../src/server/stellar.ts");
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

/**
 * Una red de mentira para los cortes. Como la de verdad: avisa el hash antes de mandar, el contrato da un pase por cuenta y
 * lo mira antes de cobrar. `corte` dice dónde se corta: "antes" de mandar, "camino" (se mandó y nunca entra) o "respuesta"
 * (entró, y no se supo). `visible`: el nodo ya la muestra. `segura`: el nodo ya puede asegurar que no entró.
 */
function redConCortes(t) {
  const red = { corte: null, visible: true, segura: false, pases: new Map(), enviados: [], cobros: [] };
  const mandar = (cobra) => (contract, account, _firma, hooks) => trackIssuance(async ({ onSubmitted }) => {
    if (red.pases.has(contract + account)) throw new ContractError("AlreadyHasPass", 2);
    if (red.corte === "antes") throw new LeaseLost("channel:0");
    const hash = `h${red.enviados.length + 1}`;
    await onSubmitted(hash);
    red.enviados.push([contract, account]);
    if (red.corte !== "camino") {
      red.pases.set(contract + account, red.pases.size + 1);
      if (cobra) red.cobros.push(account);
    }
    if (red.corte) throw new Error("se cortó");
    return { hash, number: red.pases.size };
  }, hooks);
  t.mock.method(rumboPass, "register", mandar(false));
  t.mock.method(rumboPass, "buy", mandar(true));
  t.mock.method(rumboPass, "status", async (contract, account) => {
    const number = red.visible ? red.pases.get(contract + account) : undefined;
    return { has_pass: number !== undefined, number: number ?? 0, checked_in: false, redeemed: [] };
  });
  t.mock.method(rumboPass, "neverLanded", async (hash, sentAt) => {
    assert.match(hash, /^h\d+$/);
    assert.ok(Math.abs(Date.now() - Date.parse(sentAt)) < 60_000, sentAt);
    return red.segura;
  });
  return red;
}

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
  const { event, otra, pedir } = await datos(1);
  const red = redConCortes(t);
  Object.assign(red, { corte: "respuesta", visible: false });
  assert.equal((await pedir(1)).reason, "network");
  if (MOTOR === "sqlite") {
    await closeDb();
    repo = getRepo();
  }
  assert.equal((await pedir(1, otra)).reason, "ticket_mismatch");
  const b = await pedir(2, otra);
  red.visible = true;
  const retry = await pedir(1);
  assert.deepEqual([b.reason, retry.kind, retry.chainNumber, red.enviados.length], ["sold_out", "created", 1, 1]);
  assert.equal(retry.pass.txHash, "h1", "y conserva el enlace a su transacción");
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

test("una segunda lista no mueve un envío incierto de su tipo ni de su tanda", async (t) => {
  const { event, ticket, otra, pedir } = await datos(1);
  const rows = parseGuests("name,email\nVera Lista,vera@example.org");
  const importar = (tipo) => prepareImport(repo, event, rows, { mapping: {}, statuses: ["approved"], defaultTypeId: tipo.id });
  const { run } = await importar(ticket);
  let envios = 0;
  let visible = false;
  const chain = {
    register: async (_contrato, _cuenta, _firma, hooks) => { envios++; await hooks.onSubmitted("h"); throw new ContractError("timeout", null); },
    status: async () => ({ has_pass: visible, number: visible ? 3 : 0 }),
  };
  t.mock.method(rumboPass, "status", chain.status);
  t.mock.method(rumboPass, "neverLanded", async () => false);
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
  t.mock.method(rumboPass, "register", async (contract, _cuenta, _firma, afuera) => trackIssuance(async (hooks) => {
    if (contract !== ticket.contractId) return { hash: "otro", number: 1 };
    if (++intentos > 1) throw new Error("la segunda simulación falló antes de enviar");
    await hooks.onSubmitted("original");
    throw new Error("respuesta perdida");
  }, afuera));
  t.mock.method(rumboPass, "neverLanded", async () => false);
  t.mock.method(rumboPass, "status", async () => ({ has_pass: visible, number: visible ? 8 : 0 }));
  assert.equal((await pedir(1)).reason, "network");
  assert.equal((await pedir(1)).reason, "network");
  const b = await pedir(2, otra);
  visible = true;
  const a = await pedir(1);
  assert.deepEqual([intentos, b.reason, a.kind, a.chainNumber], [1, "sold_out", "created", 8]);
});

// ---------- Cuando nadie resolvió la reserva ----------

/** Un reloj que solo avanza cuando la prueba lo dice. */
function conReloj(t) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  return { pasan: (ms) => t.mock.timers.tick(ms), vence: () => t.mock.timers.tick(ISSUE_EXPIRES_MS + 1) };
}

test("lo que se perdió en el camino se manda de nuevo recién cuando la red asegura que no entró, y hasta entonces nadie toma ese lugar", async (t) => {
  const { otra, pedir } = await datos(1);
  const red = redConCortes(t);
  red.corte = "camino";
  assert.equal((await pedir(1)).reason, "network");
  red.corte = null;
  assert.deepEqual([(await pedir(1)).reason, red.enviados.length], ["network", 1], "todavía puede entrar: solo pregunta");
  assert.equal((await pedir(2, otra)).reason, "sold_out");
  red.segura = true;
  const final = await pedir(1);
  assert.deepEqual([final.kind, final.pass.txHash, red.enviados.length], ["created", "h2", 2]);
  assert.equal((await pedir(2, otra)).reason, "sold_out");
});

test("si el servidor se cortó antes de mandar, cada quien se inscribe en su segundo intento, sin espera ni freno para el wifi", async (t) => {
  const { event, ticket, persona } = await datos(100);
  const red = redConCortes(t);
  const pedir = (id) => registerForEvent({ slug: event.slug, ticketTypeId: ticket.id, ...persona(id), clientKey: `wifi-${event.slug}` });
  const grupo = Array.from({ length: 12 }, (_, i) => i);
  red.corte = "antes";
  assert.deepEqual(new Set((await Promise.all(grupo.map(pedir))).map((r) => r.reason)), new Set(["network"]));
  red.corte = null;
  assert.deepEqual(new Set((await Promise.all(grupo.map(pedir))).map((r) => r.kind)), new Set(["created"]));
  assert.equal((await pedir("nueva")).kind, "created");
  assert.equal(red.enviados.length, 13);
});

test("los lugares que dejó tomados un corte vuelven cuando otra persona los pide, y la que sí había entrado se activa", async (t) => {
  const { event, ticket, otra, pedir, persona } = await datos(4);
  const red = redConCortes(t);
  assert.equal((await pedir("normal")).kind, "created");
  const cortes = ["antes", "camino", "respuesta"];
  for (const corte of cortes) {
    red.corte = corte;
    assert.equal((await pedir(corte)).reason, "network");
  }
  red.corte = null;
  assert.equal(await repo.eventFull(event), true);
  assert.equal((await soldOutTickets(repo, event, [ticket, otra])).size, 0, "la página sigue ofreciendo las entradas: así alguien los pide");

  const estado = async (id) => {
    const pass = await repo.findPass(event.id, (await repo.getPersonByEmail(persona(id).email)).id);
    return [pass.status, pass.issuing ?? null, pass.chainNumber, (await repo.listPassBenefits(pass.id)).map((b) => b.name)];
  };
  // De la que se mandó y no aparece todavía no se sabe nada: esa conserva su lugar.
  assert.equal((await addAtDoor(repo, event, persona("puerta"))).kind, "added");
  assert.deepEqual(await estado("antes"), ["pending", null, null, []]);
  assert.deepEqual(await estado("camino"), ["pending", "sent", null, []]);
  assert.deepEqual(await estado("respuesta"), ["active", null, 2, ["Almuerzo"]]);
  assert.equal((await pedir("nueva", otra)).reason, "sold_out");
  red.segura = true;
  assert.equal((await pedir("nueva", otra)).kind, "created");
  assert.equal((await pedir("tarde")).reason, "sold_out");
  assert.equal((await repo.listPasses(event.id)).filter((p) => p.status === "active").length, 4);
});

test("al comparar con la red, el panel también resuelve lo que dejó un corte", async (t) => {
  const { event, pedir } = await datos(5);
  const red = redConCortes(t);
  for (const corte of ["antes", "respuesta"]) {
    red.corte = corte;
    await pedir(corte);
  }
  t.mock.method(rumboPass, "info", async () => ({ capacity: 5, issued: 1, checked_in: 0 }));
  t.mock.method(rumboPass, "attendees", async () => []);
  const { passesFixed, passesChecked, mismatches } = await refreshFromChain(event, repo);
  assert.deepEqual([passesFixed, passesChecked, mismatches], [1, 1, []]);
  assert.deepEqual((await repo.listPasses(event.id)).map((p) => [p.status, p.issuing]).sort(), [["active", undefined], ["pending", undefined]]);
});

test("el servidor que se quedó colgado ya no puede mandar si otro intento siguió con esa reserva", async (t) => {
  const { pedir } = await datos(5);
  const colgado = Promise.withResolvers();
  const enviados = [];
  let intentos = 0;
  t.mock.method(rumboPass, "register", (_contrato, _cuenta, _firma, afuera) => trackIssuance(async (hooks) => {
    const intento = ++intentos;
    if (intento === 1) await colgado.promise;
    await hooks.onSubmitted(`h${intento}`);
    enviados.push(intento);
    return { hash: `h${intento}`, number: 1 };
  }, afuera));
  t.mock.method(rumboPass, "status", async () => ({ has_pass: false, number: 0 }));
  const primero = pedir(1);
  while (intentos === 0) await new Promise((resolve) => setTimeout(resolve, 5));
  // Su turno venció sin que lo renovara.
  if (MOTOR === "sqlite") globalThis.__rumboTurns.clear();
  else await getDb().run("DELETE FROM leases WHERE name LIKE 'issue:%'");
  const segundo = await pedir(1);
  colgado.resolve();
  await primero;
  assert.deepEqual([segundo.kind, segundo.pass.txHash, enviados], ["created", "h2", [2]]);
  assert.equal((await repo.getPass(segundo.pass.id)).status, "active");
});

test("la credencial queda con sus canjes en el mismo paso que la activa, aunque el servidor se corte ahí", async () => {
  const { event, ticket, persona } = await datos(1);
  const person = await repo.upsertPerson(persona(1));
  const pass = await repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: ticket.id });
  const { id } = await repo.reserveIssue(pass, ticket.contractId, "GANA");
  await repo.settleIssue(pass.id, id, { account: "GANA", chainNumber: 1 });
  assert.deepEqual((await repo.listPassBenefits(pass.id)).map((b) => b.name), ["Almuerzo"]);
});

test("con el evento lleno la página da por agotadas todas las entradas; con un contrato lleno, solo la suya", async (t) => {
  const { event, ticket, otra, pedir } = await datos(3);
  const emitidas = { [ticket.contractId]: 0, [otra.contractId]: 3 };
  t.mock.method(rumboPass, "info", async (contract) => ({ capacity: 3, issued: emitidas[contract] }));
  forgetContractCapacities();
  assert.deepEqual([...(await soldOutTickets(repo, event, [ticket, otra]))], [otra.id]);
  emitidas[otra.contractId] = 0;
  forgetContractCapacities();
  assert.equal((await soldOutTickets(repo, event, [ticket, otra])).size, 0);
  for (const [i, tipo] of [ticket, ticket, otra].entries()) assert.equal((await pedir(i, tipo)).kind, "created");
  assert.equal((await soldOutTickets(repo, event, [ticket, otra])).size, 2, "ningún contrato llegó a su tope, pero juntos llenaron el evento");
  forgetContractCapacities();
});

test("una entrada paga se cobra una sola vez, aunque la respuesta se pierda y la red tarde en mostrarla", async (t) => {
  const { event, pedir } = await datos(5);
  const paga = await repo.createTicketType({ eventId: event.id, name: "Paga", priceUsdc: 10, contractId: "CPAGA" });
  const vip = await repo.createTicketType({ eventId: event.id, name: "VIP", priceUsdc: 25, contractId: "CVIP" });
  const red = redConCortes(t);
  Object.assign(red, { corte: "respuesta", visible: false });
  assert.equal((await pedir(1, paga)).reason, "network");
  assert.equal((await pedir(1, paga)).reason, "network");
  assert.equal(rumboPass.buy.mock.callCount(), 1, "el reintento pregunta, no compra");
  assert.equal((await pedir(1, vip)).reason, "ticket_mismatch", "mientras no se sepa, no se cambia por otra, que se cobraría aparte");
  // Lo peor que puede pasar: el nodo da por perdida una que entró, y se manda la compra otra vez. La frena el contrato.
  red.segura = true;
  assert.equal((await pedir(1, paga)).reason, "network");
  assert.equal(rumboPass.buy.mock.callCount(), 2);
  Object.assign(red, { visible: true, corte: null });
  const final = await pedir(1, vip);
  assert.deepEqual([final.kind, final.ticketType.id, red.cobros.length], ["existing", paga.id, 1], "había entrado: es esa, y no se cobra otra");
});

test("quien perdió la compra puede sacar la gratis, en la página o en la puerta, apenas se sabe que no se le cobró", async (t) => {
  const { event, ticket, pedir, persona } = await datos(5);
  const paga = await repo.createTicketType({ eventId: event.id, name: "Paga", priceUsdc: 10, contractId: "CPAGA" });
  const red = redConCortes(t);
  for (const quien of ["página", "puerta"]) {
    red.corte = "camino";
    assert.equal((await pedir(quien, paga)).reason, "network");
  }
  red.corte = null;
  assert.equal((await pedir("página")).reason, "ticket_mismatch");
  assert.equal((await addAtDoor(repo, event, persona("puerta"))).reason, "ticket_mismatch");
  red.segura = true;
  assert.deepEqual([(await pedir("página")).kind, (await addAtDoor(repo, event, persona("puerta"))).kind], ["created", "added"]);
  assert.deepEqual((await repo.listPasses(event.id)).map((p) => [p.status, p.ticketTypeId]), [["active", ticket.id], ["active", ticket.id]]);
  assert.equal(red.cobros.length, 0);
});

test("a los cinco minutos otra lista retoma lo que quedó sin resolver, con la entrada que ya tenía", async (t) => {
  const reloj = conReloj(t);
  const { event, ticket, otra } = await datos(1);
  const rows = parseGuests("name,email\nVera Lista,vera@example.org");
  const importar = (tipo) => prepareImport(repo, event, rows, { mapping: {}, statuses: ["approved"], defaultTypeId: tipo.id });
  const enviados = [];
  const chain = {
    register: async (contract) => {
      enviados.push(contract);
      if (enviados.length === 1) throw new Error("el servidor se cortó antes de que llegue");
      return { hash: "h", number: 1 };
    },
    status: async () => ({ has_pass: false, number: 0 }),
  };
  const activar = (run) => activateBatch(repo, event, run.id, 5, { accounts, mailer, chain, lang: "es" });
  assert.equal((await activar((await importar(ticket)).run)).failed, 1);
  assert.equal((await importar(otra)).summary.alreadyHere, 1, "todavía puede entrar: no se la toca");
  reloj.vence();
  const { run, summary } = await importar(otra);
  assert.deepEqual([summary.resumed, summary.alreadyHere, summary.byType], [1, 0, { [ticket.id]: 1 }]);
  assert.equal((await activar(run)).activated, 1);
  assert.deepEqual(enviados, [ticket.contractId, ticket.contractId], "la credencial podía estar en ese contrato, y ahí se mandó de nuevo");
});

test("si la red asegura que no entró, el lugar se suelta en el momento", async (t) => {
  const { pedir, otra, ticket } = await datos(1);
  t.mock.method(rumboPass, "register", (contract, _cuenta, _firma, afuera) => trackIssuance(async (hooks) => {
    await hooks.onSubmitted("h");
    if (contract === ticket.contractId) throw new SubmissionRejected("venció sin entrar", null);
    return { hash: "h", number: 1 };
  }, afuera));
  assert.equal((await pedir(1)).reason, "network");
  assert.equal((await pedir(2, otra)).kind, "created");
});

test("si a la base le falta la 035, el registro lo dice, también desde la puerta", { skip: MOTOR === "sqlite" && "SQLite migra sola al abrir" }, async () => {
  const { event, pedir, persona } = await datos(3);
  const columnas = { issue_id: "TEXT", issue_target: "TEXT", issue_reserved_at: "timestamptz" };
  for (const columna of Object.keys(columnas)) await getDb().exec(`ALTER TABLE passes DROP COLUMN ${columna}`);
  try {
    const r = await pedir(1);
    assert.equal(r.reason, "network");
    assert.match(r.detail, /035-reserva-emision\.sql/);
    const { lineas } = await capturarConsola(() => addAtDoor(repo, event, persona("puerta")));
    assert.match(lineas.join("\n"), /\[puerta\].*035-reserva-emision\.sql/);
  } finally {
    for (const [columna, tipo] of Object.entries(columnas)) await getDb().exec(`ALTER TABLE passes ADD COLUMN ${columna} ${tipo}`);
  }
  assert.equal((await pedir(1)).kind, "created");
});
