// La votación del evento, sin red: abrirla y cerrarla desde el panel, anotarse desde la credencial (con la cuenta de
// prueba y con la propia), votar, y leer el resultado. El contrato es de mentira, con sus mismas reglas y sus mismos
// números de error. Una prueba mira que de un voto no quede en la base ni en el registro nada de quien lo mandó.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { capturarConsola, entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
const despliegue = join(mkdtempSync(join(tmpdir(), "rumbo-voto-")), "testnet.json");
writeFileSync(despliegue, JSON.stringify({ wasmHash: "ab".repeat(32) }));
process.env.RUMBO_VOTE_DEPLOY_JSON = despliegue;

const { Address, Keypair, Networks, StrKey, authorizeEntry, scValToNative, xdr } = await import("@stellar/stellar-sdk");
const { getDb } = await import("../src/server/base/index.ts");
const { borrarPase } = await import("../src/server/retencion/borrar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { ContractError } = await import("../src/server/stellar.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { panelCookieName } = await import("../src/server/panel-sesion.ts");
const { ballotEnrollAttempts, ballotJunkVotes } = await import("../src/server/limites.ts");
const { FIELD_ORDER, expectedEnrollEntry, rumboVote, voteArgs, voteErrorOf } = await import("../src/server/voto/contrato.ts");
const admin = await import("../src/app/api/admin/[slug]/votacion/route.ts");
const desdeElPase = await import("../src/app/api/pase/[passId]/votacion/route.ts");
const { GET: leer } = await import("../src/app/api/votacion/[id]/route.ts");
const { GET: hojas } = await import("../src/app/api/votacion/[id]/hojas/route.ts");
const { treePath, lastRoots } = await import("../src/lib/voto/arbol.ts");
const { MINIMO_ANOTADOS } = await import("../src/lib/voto/minimo.ts");
const { createBallot } = await import("../src/server/voto/votacion.ts");
const { AttemptLimiter } = await import("../src/server/limites.ts");
const { POST: votar } = await import("../src/app/api/votacion/[id]/votar/route.ts");

const repo = getRepo();

// ---------- El contrato de mentira ----------

const contratos = new Map();
const adentro = new Set();
const red = { caida: false, lecturas: 0, consultas: 0, votos: [], firmas: [], perderRespuesta: false };
const error = (n) => new ContractError(`El contrato rechazó la operación: Error(Contract, #${n})`, n);
/** La raíz de una lista, como la calcula el contrato. */
const raizDe = (compromisos) => String(treePath(compromisos.map(BigInt), 0).root);
const raiz = (c) => raizDe(c.hojas);
/** La de la lista 1, 2, 3... hasta n, que es como se anotan acá. */
const raices = new Map();
const R = (n) => raices.get(n) ?? raices.set(n, raizDe(Array.from({ length: n }, (_, i) => i + 1))).get(n);

function anotar(id, pass, cuenta, compromiso) {
  const c = contratos.get(id);
  if (c.cerrada) throw error(9);
  if (!c.passes.includes(pass)) throw error(11);
  if (!adentro.has(cuenta)) throw error(1);
  if (c.anotados.has(cuenta)) throw error(2);
  c.anotados.set(cuenta, c.hojas.length);
  c.hojas.push(compromiso);
  if (red.perderRespuesta) throw new ContractError("La transacción no se confirmó a tiempo", null);
  return { index: c.hojas.length - 1 };
}
function revisar(id, voto) {
  red.consultas++;
  if (red.caida) throw new Error("fetch failed");
  const c = contratos.get(id);
  if (c.cerrada) throw error(9);
  if (c.hojas.length < c.minEnrolled) throw error(10);
  if (voto.choice >= c.tally.length) throw error(7);
  if (!c.hojas.some((_, i) => raizDe(c.hojas.slice(0, i + 1)) === voto.root)) throw error(5);
  if (c.usados.has(voto.nullifierHash)) throw error(6);
  if (voto.proof.a.startsWith("ff")) throw new ContractError("El contrato rechazó la operación: HostError: Error(Crypto, InvalidInput)", null);
  // La segunda coordenada de `a` fuera del campo: se corta la cuenta del contrato, como contesta la red de prueba.
  if (voto.proof.a.startsWith("1f", 96)) throw new ContractError("El contrato rechazó la operación: HostError: Error(WasmVm, InvalidAction)", null);
  if (voto.proof.a.startsWith("ee")) throw error(8);
}
Object.assign(rumboVote, {
  deploy: async (spec) => {
    if (red.caida) throw new Error("fetch failed");
    const contractId = StrKey.encodeContract(randomBytes(32));
    contratos.set(contractId, { ...spec, hojas: [], anotados: new Map(), usados: new Set(), tally: Array(spec.options).fill(0), cerrada: false });
    return { contractId, hash: "d".repeat(64) };
  },
  enroll: async (id, pass, cuenta, compromiso, firmante) => {
    red.firmas.push(firmante.address);
    return anotar(id, pass, cuenta, compromiso);
  },
  prepareEnroll: async (id, pass, cuenta, compromiso) => ({ entryXdr: sinFirmar(id, pass, cuenta, compromiso), validUntilLedger: 1060, latestLedger: 1000 }),
  submitEnroll: async (id, pass, cuenta, compromiso) => anotar(id, pass, cuenta, compromiso),
  check: async (id, voto) => revisar(id, voto),
  vote: async (...args) => {
    const [id, voto] = args;
    revisar(id, voto);
    red.votos.push(args);
    const c = contratos.get(id);
    c.usados.add(voto.nullifierHash);
    c.tally[voto.choice]++;
    return { hash: "a".repeat(64), ledger: 1, returnValue: undefined };
  },
  close: async (id) => {
    const c = contratos.get(id);
    if (c.cerrada) throw error(9);
    c.cerrada = true;
    return { hash: "c".repeat(64), ledger: 1, returnValue: undefined };
  },
  info: async (id) => {
    red.lecturas++;
    if (red.caida) throw new Error("fetch failed");
    const c = contratos.get(id);
    return { enrolled: c.hojas.length, votes: c.usados.size, closed: c.cerrada, tally: [...c.tally], pollId: "77", root: raiz(c) };
  },
  enrollment: async (id, cuenta) => contratos.get(id).anotados.get(cuenta) ?? null,
  leaves: async (id, desde, cuantas) => contratos.get(id).hojas.slice(desde, desde + Math.min(cuantas, 2)),
});

/** La autorización de enroll que da a firmar la red, como la arma prepareExternalAuth. */
function sinFirmar(id, pass, cuenta, compromiso) {
  const vacia = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({ address: new Address(cuenta).toScAddress(), nonce: randomBytes(8).readBigInt64BE(), signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(id).toScAddress(), functionName: "nada", args: [] })),
      subInvocations: [],
    }),
  });
  return expectedEnrollEntry(vacia.toXdr("base64"), id, pass, cuenta, compromiso);
}

const cuentas = new Map();
globalThis.__rumboAccounts = { kind: "dev", authSigner: async (personId) => ({ address: cuentas.get(personId), signAuthEntry: async (e) => e }) };

beforeEach(async () => {
  Object.assign(red, { caida: false, consultas: 0, perderRespuesta: false, votos: [], firmas: [] });
  await ballotEnrollAttempts().clear();
  await ballotJunkVotes().clear();
});

// ---------- Los pedidos ----------

const api = async (fn, request, params) => {
  const res = await fn(await request, { params: Promise.resolve(params) });
  return { status: res.status, cuerpo: await res.json() };
};
async function evento() {
  const datos = await eventoDePrueba(repo);
  // El contrato de la credencial con una dirección de verdad: la firma de la cuenta propia la lleva adentro.
  const pass = StrKey.encodeContract(randomBytes(32));
  await repo.updateEvent(datos.event.id, { published: true });
  await getDb().run("UPDATE ticket_types SET contract_id = ? WHERE id = ?", [pass, datos.ticket.id]);
  const key = await getOrCreateOrganizerKey(datos.event.id);
  const panel = (body, headers = { cookie: `${panelCookieName(datos.event.slug)}=${encodeURIComponent(key)}` }) =>
    api(body ? admin.POST : admin.GET, pedido(`http://localhost/api/admin/${datos.event.slug}/votacion`, { method: body ? "POST" : "GET", body, headers }), { slug: datos.event.slug });
  return { ...datos, pass, panel };
}
const PREGUNTA = { action: "create", question: "¿Qué proyecto te gustó más?", options: ["Quinua", "Tarpuy", "Wayra"], minEnrolled: 10 };
/** Con un mínimo de tres, como la del evento de muestra: el panel pide diez. */
async function votacionAbierta() {
  const e = await evento();
  const { ok, ballot, error: motivo } = await createBallot(repo, await repo.getEventById(e.event.id), { ...PREGUNTA, minEnrolled: 3 }, 3);
  assert.equal(ok, true, motivo);
  return { ...e, id: ballot.id };
}
async function persona(e, { entro = true, name = "Ana Prueba", email, account = Keypair.random().publicKey() } = {}) {
  const { person, pass } = await paseDePrueba(repo, e, { name, email, account });
  cuentas.set(person.id, account);
  if (entro) {
    await repo.updatePass(pass.id, { status: "checked_in" });
    adentro.add(account);
  }
  const k = await getOrCreateAccessKey(pass.id);
  const url = `http://localhost/api/pase/${pass.id}/votacion?k=${k}`;
  return { person, pass, account, k, anotarse: (body) => api(desdeElPase.POST, pedido(url, { body }), { passId: pass.id }), ver: () => api(desdeElPase.GET, pedido(url, { method: "GET" }), { passId: pass.id }) };
}
const voto = (extra = {}) => ({ root: R(3), nullifierHash: String(BigInt(`0x${randomBytes(30).toString("hex")}`)), choice: 1, proof: { a: "0a".repeat(96), b: "0b".repeat(192), c: "0c".repeat(96) }, ...extra });
const mandar = (id, body, opciones = {}) => api(votar, pedido(`http://localhost/api/votacion/${id}/votar`, { body, ...opciones }), { id });
const estado = (id) => api(leer, pedido(`http://localhost/api/votacion/${id}`, { method: "GET" }), { id });
const lista = (id) => api(hojas, pedido(`http://localhost/api/votacion/${id}/hojas`, { method: "GET" }), { id });
async function conTres() {
  const e = await votacionAbierta();
  for (let i = 1; i <= 3; i++) assert.deepEqual(await (await persona(e)).anotarse({ ballotId: e.id, commitment: String(i) }), { status: 200, cuerpo: { index: i - 1 } });
  return e;
}

// ---------- Las pruebas ----------

test("el panel abre una votación con los contratos de sus credenciales, y sin acceso no", async () => {
  const e = await evento();
  assert.equal((await e.panel(PREGUNTA, {})).status, 401);
  assert.equal((await e.panel(PREGUNTA, { origin: "https://otro.example" })).status, 403);
  const { cuerpo } = await e.panel({ ...PREGUNTA, question: "  ¿Qué   proyecto te gustó más? " });
  assert.equal(cuerpo.ballot.question, PREGUNTA.question);
  assert.deepEqual([cuerpo.ballot.status, cuerpo.ballot.options, cuerpo.ballot.minEnrolled], ["open", PREGUNTA.options, 10]);
  const publico = await estado(cuerpo.ballot.id);
  const { contractId, explorerUrl, ...resto } = publico.cuerpo;
  assert.deepEqual(contratos.get(contractId).passes, [e.pass]);
  assert.ok(explorerUrl.endsWith(`/contract/${contractId}`));
  assert.deepEqual(resto, {
    id: cuerpo.ballot.id,
    event: { slug: e.event.slug, name: e.event.name },
    question: PREGUNTA.question,
    options: PREGUNTA.options.map((label) => ({ label, votes: 0 })),
    checkedIn: 0, enrolled: 0, voted: 0, minEnrolled: 10, status: "open", pollId: "77", root: raizDe([]),
  });
  const panel = await e.panel();
  assert.equal(panel.cuerpo.available, true);
  assert.deepEqual(panel.cuerpo.ballots.map((b) => b.id), [cuerpo.ballot.id]);
});

test("lo que no sirve para abrir una votación se dice, y no despliega nada", async () => {
  const e = await evento();
  const antes = contratos.size;
  const casos = [
    [{ question: "a" }, "question"], [{ question: 3 }, "question"], [{ question: "a".repeat(141) }, "question"],
    [{ options: ["una"] }, "options"], [{ options: ["Quinua", " quinua "] }, "options"], [{ options: ["Quinua", ""] }, "options"], [{ options: "Quinua" }, "options"], [{ options: Array.from({ length: 33 }, (_, i) => `Equipo ${i}`) }, "options"],
    [{ minEnrolled: 5 }, "min_enrolled"], [{ minEnrolled: 9 }, "min_enrolled"], [{ minEnrolled: "10" }, "min_enrolled"], [{ minEnrolled: 1025 }, "min_enrolled"],
  ];
  for (const [cambio, esperado] of casos) assert.deepEqual(await e.panel({ ...PREGUNTA, ...cambio }), { status: 400, cuerpo: { error: esperado } });
  assert.equal((await e.panel({ action: "otra" })).status, 400);
  await repo.updateEvent(e.event.id, { published: false });
  assert.deepEqual(await e.panel(PREGUNTA), { status: 409, cuerpo: { error: "not_published" } });
  await repo.updateEvent(e.event.id, { published: true });
  red.caida = true;
  assert.deepEqual((await capturarConsola(() => e.panel(PREGUNTA))).resultado, { status: 502, cuerpo: { error: "network" } });
  assert.equal(contratos.size, antes);
});

test("el mínimo alcanza para que el resultado no diga qué votó cada persona", () => {
  // La cuenta de docs/paper, sección 5: con dos opciones, si todos los votos son iguales se saben todos.
  const seSabenTodos = (votos, favorita) => favorita ** votos + (1 - favorita) ** votos;
  assert.ok(seSabenTodos(5, 0.5) > 0.06, "con los cinco de antes, una de cada dieciséis veces");
  assert.ok(seSabenTodos(MINIMO_ANOTADOS.desde, 0.5) < 0.002);
  assert.ok(seSabenTodos(MINIMO_ANOTADOS.sugerido, 0.79) < 0.01, "el que se sugiere aguanta hasta una favorita con el 79 %");
});

test("una votación que ya estaba abierta con un mínimo de cinco sigue con cinco", async () => {
  const e = await evento();
  const { ballot } = await createBallot(repo, await repo.getEventById(e.event.id), { ...PREGUNTA, minEnrolled: 5 }, 5);
  for (let i = 1; i <= 4; i++) await (await persona(e)).anotarse({ ballotId: ballot.id, commitment: String(i) });
  assert.deepEqual(await mandar(ballot.id, voto({ root: R(4) })), { status: 409, cuerpo: { error: "too_few" } });
  await (await persona(e)).anotarse({ ballotId: ballot.id, commitment: "5" });
  assert.equal((await mandar(ballot.id, voto({ root: R(5) }))).status, 200);
  assert.deepEqual((await e.panel()).cuerpo.ballots.map((b) => b.minEnrolled), [5]);
});

test("se anota quien entró, una sola vez, y nadie más", async () => {
  const e = await votacionAbierta();
  const ana = await persona(e);
  assert.deepEqual((await ana.ver()).cuerpo, { checkedIn: true, ballots: [{ id: e.id, question: PREGUNTA.question, status: "open" }] });
  assert.deepEqual(await ana.anotarse({ ballotId: e.id, commitment: "123" }), { status: 200, cuerpo: { index: 0 } });
  assert.deepEqual(red.firmas, [ana.account], "firma su cuenta, por el servidor");
  assert.deepEqual(await ana.anotarse({ ballotId: e.id, commitment: "123" }), { status: 200, cuerpo: { index: 0 } }, "el mismo pedido otra vez no es un error");
  assert.deepEqual(await ana.anotarse({ ballotId: e.id, commitment: "456" }), { status: 409, cuerpo: { error: "already_enrolled" } });

  const beto = await persona(e, { entro: false });
  assert.deepEqual(await beto.anotarse({ ballotId: e.id, commitment: "7" }), { status: 409, cuerpo: { error: "not_checked_in", pending: false } });
  // La puerta la leyó recién: su entrada está en camino, y todavía no figura en su credencial ni en la red.
  await repo.recordCheckIn({ clientId: `puerta-${beto.pass.id}`, eventId: e.event.id, passId: beto.pass.id, scannerId: "puerta" });
  assert.deepEqual(await beto.anotarse({ ballotId: e.id, commitment: "7" }), { status: 409, cuerpo: { error: "not_checked_in", pending: true } });
  await repo.updatePass(beto.pass.id, { status: "checked_in" });
  assert.deepEqual(await beto.anotarse({ ballotId: e.id, commitment: "7" }), { status: 409, cuerpo: { error: "not_checked_in", pending: true } });

  for (const commitment of ["0", "-1", "0x10", 5, String(FIELD_ORDER), "9".repeat(79)]) assert.equal((await ana.anotarse({ ballotId: e.id, commitment })).cuerpo.error, "invalid");
  const ajena = await votacionAbierta();
  assert.equal((await ana.anotarse({ ballotId: ajena.id, commitment: "8" })).status, 404, "una votación de otro evento");
  const mala = await api(desdeElPase.POST, pedido(`http://localhost/api/pase/${ana.pass.id}/votacion?k=otra`, { body: { ballotId: e.id, commitment: "8" } }), { passId: ana.pass.id });
  assert.equal(mala.status, 404, "sin la clave de la credencial");
});

test("si se pierde la respuesta de la anotación, el segundo pedido encuentra su lugar", async () => {
  const e = await votacionAbierta();
  const ana = await persona(e);
  red.perderRespuesta = true;
  const { resultado } = await capturarConsola(() => ana.anotarse({ ballotId: e.id, commitment: "99" }));
  assert.deepEqual(resultado, { status: 503, cuerpo: { error: "busy" } });
  red.perderRespuesta = false;
  assert.deepEqual(await ana.anotarse({ ballotId: e.id, commitment: "99" }), { status: 200, cuerpo: { index: 0 } });
});

test("con la cuenta propia, la anotación la firma el dispositivo de la persona", async () => {
  const e = await votacionAbierta();
  const llave = Keypair.random();
  const caro = await persona(e, { account: llave.publicKey() });
  await repo.linkWallet({ personId: caro.person.id, provider: "pollar", publicKey: llave.publicKey() });
  const pide = await caro.anotarse({ ballotId: e.id, commitment: "31" });
  assert.equal(pide.status, 409);
  assert.equal(pide.cuerpo.error, "sign_required");
  const firmarCon = async (quien) => (await authorizeEntry(xdr.SorobanAuthorizationEntry.fromXdr(pide.cuerpo.authEntry, "base64"), quien, pide.cuerpo.validUntilLedger, Networks.TESTNET)).toXdr("base64");
  const signedAuthEntry = await firmarCon(llave);
  const invalida = { status: 400, cuerpo: { error: "signature_invalid" } };
  assert.deepEqual(await caro.anotarse({ ballotId: e.id, commitment: "32", signedAuthEntry }), invalida, "firmó otro compromiso");
  assert.deepEqual(await caro.anotarse({ ballotId: e.id, commitment: "31", signedAuthEntry: pide.cuerpo.authEntry }), invalida, "sin firmar");
  assert.deepEqual(await caro.anotarse({ ballotId: e.id, commitment: "31", signedAuthEntry: "basura" }), invalida);
  assert.equal(contratos.get((await estado(e.id)).cuerpo.contractId).hojas.length, 0);
  assert.deepEqual(await caro.anotarse({ ballotId: e.id, commitment: "31", signedAuthEntry }), { status: 200, cuerpo: { index: 0 } });
  assert.deepEqual(red.firmas, [], "el servidor no firmó por ella");
});

for (const propia of [false, true]) {
  test(`tras separar la credencial borrada, vota con su cuenta ${propia ? "Pollar" : "de prueba"}`, async () => {
    const e = await votacionAbierta();
    const llave = Keypair.random();
    const ana = await persona(e, { account: llave.publicKey(), entro: false });
    const otro = await paseDePrueba(repo, await eventoDePrueba(repo), { email: ana.person.email, account: ana.account });
    if (propia) await repo.linkWallet({ personId: ana.person.id, provider: "pollar", publicKey: ana.account });
    else await repo.saveDevAccount({ personId: ana.person.id, publicKey: ana.account, secretKey: llave.secret(), funded: true });
    await getDb().transaction((tx) => borrarPase(tx, ana.pass.id, "solicitud", new Date().toISOString()));
    await repo.updatePass(ana.pass.id, { status: "checked_in" });
    adentro.add(ana.account);
    const pedido = { ballotId: e.id, commitment: "23" };
    if (propia) {
      const { status, cuerpo } = await ana.anotarse(pedido);
      assert.deepEqual([status, cuerpo.error], [409, "sign_required"]);
      const entrada = xdr.SorobanAuthorizationEntry.fromXdr(cuerpo.authEntry, "base64");
      pedido.signedAuthEntry = (await authorizeEntry(entrada, llave, cuerpo.validUntilLedger, Networks.TESTNET)).toXdr("base64");
    }
    assert.deepEqual(await ana.anotarse(pedido), { status: 200, cuerpo: { index: 0 } });
    assert.deepEqual(red.firmas, propia ? [] : [ana.account]);
    const { person } = await repo.getPassView(ana.pass.id);
    assert.notEqual(person.id, ana.person.id);
    assert.deepEqual([person.name, person.email], ["", ""]);
    assert.deepEqual((await repo.getPassView(otro.pass.id)).person, ana.person);
  });
}

test("la lista sale entera, en orden y con su raíz, aunque la red la dé de a pedazos", async () => {
  const e = await conTres();
  assert.deepEqual((await lista(e.id)).cuerpo, { leaves: ["1", "2", "3"], root: R(3) });
  await (await persona(e)).anotarse({ ballotId: e.id, commitment: "4" });
  assert.deepEqual((await lista(e.id)).cuerpo, { leaves: ["1", "2", "3", "4"], root: R(4) });
});

test("la votación, su lista y los votos también se piden por la dirección del contrato, que no depende de quién pregunta", async () => {
  const e = await conTres();
  const { contractId } = (await estado(e.id)).cuerpo;
  assert.deepEqual((await estado(contractId)).cuerpo, (await estado(e.id)).cuerpo);
  assert.deepEqual((await lista(contractId)).cuerpo, { leaves: ["1", "2", "3"], root: R(3) });
  assert.equal((await mandar(contractId, voto())).status, 200);
  assert.equal((await estado(e.id)).cuerpo.voted, 1);
  assert.equal((await estado(StrKey.encodeContract(randomBytes(32)))).status, 404);
});

test("un voto cuenta una vez, y cada rechazo dice por qué", async () => {
  const e = await votacionAbierta();
  assert.deepEqual(await mandar(e.id, voto()), { status: 409, cuerpo: { error: "too_few" } });
  for (let i = 1; i <= 3; i++) await (await persona(e)).anotarse({ ballotId: e.id, commitment: String(i) });
  const bueno = voto();
  const { status, cuerpo } = await mandar(e.id, bueno);
  assert.equal(status, 200);
  assert.equal(cuerpo.txHash, "a".repeat(64));
  assert.ok(cuerpo.explorerUrl.endsWith(`/tx/${cuerpo.txHash}`));
  assert.deepEqual((await estado(e.id)).cuerpo.options.map((o) => o.votes), [null, null, null], "abierta, dice cuántas personas votaron y no cómo va cada opción");
  assert.equal((await estado(e.id)).cuerpo.voted, 1);
  assert.deepEqual(await mandar(e.id, bueno), { status: 409, cuerpo: { error: "already_voted" } });
  assert.deepEqual(await mandar(e.id, voto({ root: "5" })), { status: 409, cuerpo: { error: "stale_root" } });
  const { proof } = bueno;
  const invalidos = [
    voto({ choice: 9 }), voto({ choice: -1 }), voto({ choice: "1" }), voto({ nullifierHash: String(FIELD_ORDER + 1n) }),
    voto({ proof: { ...proof, a: "ff".repeat(96) } }), voto({ proof: { ...proof, a: "0a".repeat(48) + "1f".repeat(48) } }), voto({ proof: { ...proof, a: "ee".repeat(96) } }), voto({ proof: { ...proof, a: "0a" } }), voto({ proof: { ...proof, d: "00" } }), null, "texto", [], {},
  ];
  for (const malo of invalidos) assert.deepEqual(await mandar(e.id, malo), { status: 400, cuerpo: { error: "invalid" } }, JSON.stringify(malo));
  assert.equal(red.votos.length, 1, "a la red fue uno solo");
  assert.equal((await mandar("no-existe", voto())).status, 404);
});

test("un voto con cualquier dato de más se rechaza entero", async () => {
  const e = await conTres();
  for (const extra of [{ passId: "AAAAAAAA" }, { k: "clave" }, { lang: "es" }, { email: "ana@example.com" }]) {
    assert.deepEqual(await mandar(e.id, voto(extra)), { status: 400, cuerpo: { error: "invalid" } });
  }
  assert.equal(red.votos.length, 0);
});

/** Todas las filas de todas las tablas, en texto. */
async function todaLaBase() {
  const db = getDb();
  const tablas = db.dialect === "sqlite" ? "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'" : "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public'";
  const filas = {};
  for (const { name } of await db.all(tablas)) filas[name] = (await db.all(`SELECT * FROM ${name}`)).map((f) => JSON.stringify(f)).sort();
  return filas;
}

test("de un voto no queda nada: ni en la base, ni en el registro, ni en lo que sale a la red", async () => {
  const e = await conTres();
  const ana = await persona(e, { name: "Anahí Quispe", email: "anahi.quispe@example.com" });
  await ana.anotarse({ ballotId: e.id, commitment: "4" });
  const deAna = ["Anahí", "Quispe", "anahi.quispe@example.com", "181.115.7.9", ana.pass.id, ana.person.id, ana.account, ana.k, "NavegadorDeAna"];
  // El peor caso: el pedido llega con las cookies y las cabeceras que lo delatarían.
  const opciones = { ip: "181.115.7.9", headers: { cookie: `rumbo=${ana.k}`, referer: `http://localhost/p/${ana.pass.id}?k=${ana.k}`, "user-agent": "NavegadorDeAna", "x-forwarded-for": "181.115.7.9" } };
  const antes = await todaLaBase();
  assert.ok(JSON.stringify(antes).includes(ana.pass.id), "la base se está leyendo de verdad");

  const bueno = voto({ root: R(4) });
  const { resultado, lineas } = await capturarConsola(() => mandar(e.id, bueno, opciones));
  assert.equal(resultado.status, 200);
  assert.deepEqual(await todaLaBase(), antes, "un voto bueno no escribe nada");
  assert.deepEqual(lineas, [], "ni deja una línea en el registro");
  const [contrato, enviado] = red.votos[0];
  assert.deepEqual([contrato, enviado], [(await estado(e.id)).cuerpo.contractId, bueno], "a la red va el voto y nada más");

  // Los que fallan: uno que no vale y otro con la red caída.
  const malos = await capturarConsola(async () => {
    await mandar(e.id, voto({ root: R(4), choice: 9 }), opciones);
    red.caida = true;
    assert.deepEqual(await mandar(e.id, voto({ root: R(4) }), opciones), { status: 503, cuerpo: { error: "busy" } });
  });
  const despues = await todaLaBase();
  const nuevas = Object.entries(despues).flatMap(([tabla, filas]) => filas.filter((f) => !antes[tabla].includes(f)));
  for (const dato of deAna) {
    assert.ok(!nuevas.join().includes(dato), `quedó en la base: ${dato}`);
    assert.ok(!malos.lineas.join().includes(dato), `quedó en el registro: ${dato}`);
  }
});

test("el freno de las pruebas falsas es de la votación, no de quien las manda, y no frena a otra", async () => {
  const e = await conTres();
  const otra = await conTres();
  const falsa = voto({ proof: { ...voto().proof, a: "ee".repeat(96) } });
  const fueraDelCampo = voto({ proof: { ...voto().proof, a: "0a".repeat(48) + "1f".repeat(48) } });
  for (let i = 0; i < 598; i++) await ballotJunkVotes().note(e.id);
  assert.equal((await mandar(e.id, falsa)).status, 400);
  assert.equal((await mandar(e.id, fueraDelCampo)).status, 400, "un punto fuera del campo también cuenta");
  assert.deepEqual(await mandar(e.id, voto(), { ip: "190.0.0.1" }), { status: 503, cuerpo: { error: "busy" } });
  assert.deepEqual(await mandar(e.id, voto(), { ip: "190.0.0.2" }), { status: 503, cuerpo: { error: "busy" } });
  assert.equal((await mandar(otra.id, voto())).status, 200);
});

test("lo mal escrito, la raíz inventada y el voto repetido no cuentan para el freno ni le cuestan nada a la red", async () => {
  const e = await conTres();
  const bueno = voto();
  assert.equal((await mandar(e.id, bueno)).status, 200);
  assert.equal((await mandar(e.id, bueno)).cuerpo.error, "already_voted");
  const { consultas, lecturas } = red;
  for (let i = 0; i < 700; i++) {
    const [body, error] = [[{}, "invalid"], [voto({ choice: 7 }), "invalid"], [voto({ root: String(i + 5) }), "stale_root"], [bueno, "already_voted"], [voto({ root: R(2) }), "too_few"]][i % 5];
    assert.equal((await mandar(e.id, body)).cuerpo.error, error);
  }
  assert.equal(red.consultas, consultas, "ninguno llegó a probarse en la red");
  assert.ok(red.lecturas - lecturas <= 5, "la votación se vuelve a leer una vez por segundo, no una por pedido");
  assert.equal((await mandar(e.id, voto())).status, 200, "quien vota de verdad sigue entrando");
});

test("un voto armado con una lista de hace un rato entra, y con una que este servidor todavía no leyó también", async () => {
  const e = await conTres();
  await (await persona(e)).anotarse({ ballotId: e.id, commitment: "4" });
  assert.equal((await mandar(e.id, voto({ root: R(3) }))).status, 200);
  // Otra instancia anotó a alguien: la copia de esta no se enteró.
  const { contractId } = (await estado(e.id)).cuerpo;
  contratos.get(contractId).hojas.push("5");
  globalThis.__rumboVoteCopies.get(contractId).at = Date.now() - 1_500;
  assert.equal((await mandar(e.id, voto({ root: R(5) }))).status, 200);
});

test("las últimas raíces de la lista son las que tuvo con cada anotación", () => {
  const hojas = Array.from({ length: 45 }, (_, i) => BigInt(i + 1));
  assert.deepEqual(lastRoots(hojas, 32).map(String), Array.from({ length: 32 }, (_, i) => R(14 + i)));
  assert.deepEqual(lastRoots(hojas.slice(0, 3), 32).map(String), [R(1), R(2), R(3)]);
  assert.deepEqual(lastRoots([], 32), []);
});

test("con cien pruebas falsas por segundo, la votación atiende dos tercios del tiempo", () => {
  let ahora = 0;
  // Los mismos valores que ballotJunkVotes, con un reloj propio.
  const freno = new AttemptLimiter(ballotJunkVotes().limits, () => ahora);
  let ocupada = 0;
  for (; ahora < 600_000; ahora += 10) {
    if (freno.blockedFor("v") > 0) ocupada++;
    else freno.note("v");
  }
  assert.ok(ocupada / 60_000 < 0.35, `ocupada el ${(ocupada / 600).toFixed(0)}% del tiempo`);
});

test("si la confirmación no llega pero el voto entró, se contesta que entró", async () => {
  const e = await conTres();
  const { __rumboRpc } = globalThis;
  const enviar = rumboVote.vote;
  rumboVote.vote = async (_id, _voto, hooks) => {
    await hooks.onSubmitted("e".repeat(64));
    throw new ContractError("La transacción no se confirmó a tiempo", null);
  };
  try {
    globalThis.__rumboRpc = { getTransaction: async () => ({ status: "SUCCESS" }) };
    assert.equal((await mandar(e.id, voto())).cuerpo.txHash, "e".repeat(64));
    globalThis.__rumboRpc = { getTransaction: async () => ({ status: "NOT_FOUND" }) };
    assert.deepEqual((await capturarConsola(() => mandar(e.id, voto()))).resultado, { status: 503, cuerpo: { error: "busy" } });
  } finally {
    rumboVote.vote = enviar;
    globalThis.__rumboRpc = __rumboRpc;
  }
});

test("cerrada no se vota ni se anota nadie, el resultado queda y no se reabre", async () => {
  const e = await conTres();
  await mandar(e.id, voto());
  const ajeno = await evento();
  assert.equal((await ajeno.panel({ action: "close", ballotId: e.id })).status, 404, "la de otro evento no se cierra");
  const { contractId } = (await estado(e.id)).cuerpo;
  // El cierre anterior entró en la red y su respuesta se perdió.
  contratos.get(contractId).cerrada = true;
  const cierre = await e.panel({ action: "close", ballotId: e.id });
  assert.equal(cierre.cuerpo.ballot.status, "closed");
  assert.ok(cierre.cuerpo.ballot.closedAt);
  assert.deepEqual(await e.panel({ action: "close", ballotId: e.id }), cierre, "cerrarla de nuevo no cambia nada");
  assert.deepEqual(await mandar(e.id, voto()), { status: 409, cuerpo: { error: "closed" } });
  assert.deepEqual(await (await persona(e)).anotarse({ ballotId: e.id, commitment: "9" }), { status: 409, cuerpo: { error: "closed" } });
  const final = (await estado(e.id)).cuerpo;
  assert.deepEqual([final.status, final.voted, final.options.map((o) => o.votes)], ["closed", 1, [0, 1, 0]]);
});

test("cien visitas a la vez le preguntan una sola vez a la red, y si se cae se ve lo último", async () => {
  const e = await conTres();
  const antes = red.lecturas;
  const vistas = await Promise.all(Array.from({ length: 100 }, () => estado(e.id)));
  assert.ok(vistas.every((v) => v.status === 200));
  assert.equal(red.lecturas - antes, 1);
  red.caida = true;
  const { contractId } = vistas[0].cuerpo;
  globalThis.__rumboVoteCopies.get(contractId).at = 0;
  assert.equal((await estado(e.id)).cuerpo.enrolled, 3);
});

test("en Solana no hay votaciones, y nada falla", async () => {
  const e = await conTres();
  const ana = await persona(e);
  process.env.RUMBO_CHAIN = "solana";
  try {
    assert.deepEqual(await e.panel(), { status: 200, cuerpo: { available: false, ballots: [] } });
    assert.deepEqual(await e.panel(PREGUNTA), { status: 409, cuerpo: { error: "not_available" } });
    assert.deepEqual((await ana.ver()).cuerpo.ballots, []);
    assert.equal((await ana.anotarse({ ballotId: e.id, commitment: "5" })).status, 404);
    assert.equal((await estado(e.id)).status, 404);
    assert.equal((await mandar(e.id, voto())).status, 404);
  } finally {
    delete process.env.RUMBO_CHAIN;
  }
});

test("los argumentos del voto van en el orden y la forma del contrato", () => {
  const v = voto();
  const [root, nullifierHash, choice, proof] = voteArgs(v);
  assert.deepEqual([scValToNative(root), scValToNative(nullifierHash), scValToNative(choice)], [BigInt(R(3)), BigInt(v.nullifierHash), 1]);
  assert.equal(root.type, "scvU256");
  const p = scValToNative(proof);
  assert.deepEqual(Object.keys(p), ["a", "b", "c"]);
  assert.equal(Buffer.from(p.b).toString("hex"), v.proof.b);
  assert.equal(voteErrorOf(error(6)), "AlreadyVoted", "el número es del contrato de la votación, no del de las credenciales");
  assert.equal(voteErrorOf(new Error("otra cosa")), null);
});
