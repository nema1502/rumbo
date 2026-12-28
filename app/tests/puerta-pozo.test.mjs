// El servidor y el panel de la puerta de dos firmas, sin red: elegirla y publicar con ella, por dónde entra y canjea cada
// credencial, las lecturas que llegan por la API, abrir el pozo aunque se corte a la mitad, y quién puede tocar qué. Los
// contratos son de mentira y anotan cada llamada.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { beforeEach, test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { capturarConsola, entornoDePrueba, eventoDePrueba, paseDePrueba, pedido, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.STELLAR_GATE_SECRET = Keypair.random().secret();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const stellar = await import("../src/server/stellar.ts");
const { ContractError, UsdcUnavailable, rumboPass, walletChain } = stellar;
const { networkChain, processScanItems } = await import("../src/server/escaner.ts");
const { replayPending } = await import("../src/server/escaner-reenviar.ts");
const { ensureTicketTypeContract, publishEvent, publishStep } = await import("../src/server/kit/publicar.ts");
const { createEventFromTemplate, TEMPLATES } = await import("../src/server/kit/plantillas.ts");
const { defaultDraft, draftVersion, parseDraftForm, readDraft, saveDraft } = await import("../src/server/kit/borrador.ts");
const { countEventContracts } = await import("../src/server/kit/contratos-del-evento.ts");
const { isPublicKind } = await import("../src/lib/credential-kinds.ts");
const { ensureStationCodes, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { panelCookieName } = await import("../src/server/panel-sesion.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { getEventPublicKey } = await import("../src/server/qr-keys.ts");
const T = await import("../src/server/presencia/tablas.ts");
const { countPeople } = await import("../src/server/presencia/contar.ts");
const { resumeCounting } = await import("../src/server/presencia/despues.ts");
const { eventPoolNumbers, openEventPool, sponsorshipState } = await import("../src/server/presencia/pozo-evento.ts");
const { gateClosesAt } = await import("../src/server/presencia/contrato.ts");
const { POOL_WASM, GATE_WASM, poolNetwork } = await import("../src/server/pozo.ts");
const { liveGate, scanGate } = await import("../src/server/presencia/puerta.ts");
const { ed25519Sign } = await import("../src/lib/ed25519.ts");
const { deviceLetters, proveReading } = await import("../src/lib/presencia-lectura.ts");
const { buildSignedPayload } = await import("../src/lib/qr-live.ts");
const { verifyQrSignature } = await import("../src/lib/qr-verify.ts");
const abrir = await import("../src/app/api/scan/open/route.ts");
const sincronizar = await import("../src/app/api/scan/sync/route.ts");
const llave = await import("../src/app/api/pase/[passId]/llave/route.ts");
const verPase = await import("../src/app/api/pase/[passId]/route.ts");
const auspicio = await import("../src/app/api/admin/[slug]/auspicio/route.ts");
const escaneres = await import("../src/app/api/admin/[slug]/escaneres/route.ts");

const repo = getRepo();
const contrato = () => StrKey.encodeContract(randomBytes(32));
const cuenta = () => Keypair.random().publicKey();
const hash = () => randomBytes(32).toString("hex");
const b64 = (bytes) => Buffer.from(bytes).toString("base64url");
const esperar = async (listo) => {
  for (let i = 0; i < 200 && !(await listo()); i++) await new Promise((r) => setTimeout(r, 10));
};
function celular() {
  const seed = new Uint8Array(randomBytes(32));
  const publicKey = new Uint8Array(Keypair.fromRawEd25519Seed(Buffer.from(seed)).rawPublicKey());
  return { publicKey, clave: b64(publicKey), sign: (message) => ed25519Sign(seed, message) };
}

// ---------- La red de mentira ----------

/** Lo que se le pidió a la red, en orden, y lo que tiene que fallar: `falla[paso]` se lanza una vez. */
let red;
beforeEach(() => {
  red = { pedidos: [], falla: {}, entradas: new Set(), contadas: new Set(), claves: new Set(), depositos: new Map(), linea: true };
});
const pedir = async (paso, ...args) => {
  red.pedidos.push([paso, ...args]);
  const error = red.falla[paso];
  delete red.falla[paso];
  if (error) throw error;
};
const pasos = () => red.pedidos.map(([paso]) => paso);
const yaEntro = () => new ContractError("Error(Contract, #4)", 4);
const caida = () => new Error("fetch failed");
walletChain.hasTestTrustline = async () => red.linea;
rumboPass.checkIn = async (...args) => {
  await pedir("check_in", ...args);
  return { hash: hash(), arrival: 1 };
};
rumboPass.redeem = async (...args) => {
  await pedir("redeem", ...args);
  return { hash: hash() };
};
globalThis.__rumboPresenceChain = {
  gate: {
    addPass: (...args) => pedir("add_pass", ...args),
    openStation: async (...args) => {
      await pedir("open_station", ...args);
      return { station: 1 };
    },
    setKey: async (gate, k) => {
      await pedir("set_key", k.key);
      red.claves.add(k.key);
      return { hash: hash() };
    },
    admit: async (gate, pass, account, hooks) => {
      await pedir("admit", gate, pass, account);
      if (red.entradas.has(account)) throw yaEntro();
      red.entradas.add(account);
      const tx = hash();
      await hooks.onSubmitted?.(tx);
      return { hash: tx };
    },
    redeem: async (...args) => {
      await pedir("gate_redeem", ...args.slice(0, 4));
      return { hash: hash() };
    },
    recordMany: async (gate, reads) => {
      await pedir("record_many", reads.length);
      const codes = reads.map((r) => {
        if (red.contadas.has(r.attendee)) return 101;
        if (!red.claves.has(r.scanner)) return 102;
        red.contadas.add(r.attendee);
        red.entradas.add(r.attendee);
        return 0;
      });
      if (red.seCortaDespues) {
        red.seCortaDespues = false;
        throw caida();
      }
      return { codes, hash: codes.includes(0) ? hash() : null };
    },
  },
  pool: {
    deploy: async () => {
      await pedir("pool_contract");
      return contrato();
    },
    createGate: async (pool, terms) => {
      await pedir("create_gate", pool, terms);
      return { contractId: contrato() };
    },
    fund: (sponsor, amount) => pedir("fund", sponsor.publicKey(), amount),
    open: async (pool, terms, sponsor, hooks) => {
      const tx = hash();
      await hooks.onSubmitted(tx);
      if (red.depositoEntraYSeCorta) {
        red.depositos.set(tx, 9);
        red.pedidos.push(["open", pool, terms]);
        throw caida();
      }
      await pedir("open", pool, terms);
      red.depositos.set(tx, 9);
      return { id: 9 };
    },
    openedBy: async (tx) => {
      await pedir("opened_by", tx);
      return red.depositos.get(tx) ?? red.siNoEsta ?? "missing";
    },
    settle: async (pool, id) => {
      await pedir("settle", id);
      return null;
    },
  },
};
/** Un desplegador que anota lo que se le pidió, como el de las demás pruebas de publicar. */
const desplegador = () => ({
  deploy: async (spec) => {
    await pedir("deploy", spec);
    return contrato();
  },
  allow: async () => ({ ok: false, reason: "not_configured", detail: null }),
});

// ---------- Elegirla y publicar ----------

const lunes = () => `${new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)}T09:00`;
const borrador = async (cambio = {}) => createEventFromTemplate(repo, { template: "meetup", lang: "es", name: `Puerta ${randomBytes(4).toString("hex")}`, startsAtLocal: lunes(), place: "Sucre", organizerName: "GDG", capacity: 80, organizerAccount: cuenta(), ...cambio });
const conLaOpcion = async (fn) => {
  process.env.RUMBO_PRESENCE = "1";
  try {
    return await fn();
  } finally {
    delete process.env.RUMBO_PRESENCE;
  }
};
const guardar = async (event, sponsorPays) => saveDraft(repo, await repo.getEventById(event.id), { ...defaultDraft(TEMPLATES.meetup, "es"), sponsorPays }, "es");

test("sin la variable no se ofrece ni se puede elegir; con ella se elige, se saca, y cuenta como un cambio del borrador", async () => {
  const event = await borrador();
  assert.equal((await readDraft(repo, event, "es")).sponsorPays, null);
  await guardar(event, true);
  assert.equal(await T.getEventGate(event.id), null, "un formulario armado a mano tampoco la prende");
  const antes = await draftVersion(repo, event);
  await conLaOpcion(async () => {
    assert.deepEqual((await readDraft(repo, event, "es")).sponsorPays, { chosen: false, fixed: false });
    assert.equal(await draftVersion(repo, event), antes);
    const form = new FormData();
    form.set("auspicio", "on");
    assert.equal(parseDraftForm(form, TEMPLATES.meetup).sponsorPays, true);
    await guardar(event, true);
    assert.deepEqual((await readDraft(repo, event, "es")).sponsorPays, { chosen: true, fixed: false });
    assert.notEqual(await draftVersion(repo, event), antes);
    await guardar(event, undefined);
    assert.ok(await T.getEventGate(event.id), "guardar sin decir nada no la toca");
    await guardar(event, false);
  });
  assert.equal(await T.getEventGate(event.id), null);
});

test("sin la puerta, publicar le pide a la red lo mismo que siempre", async () => {
  const event = await borrador();
  assert.equal((await publishEvent(repo, event, desplegador())).ok, true);
  assert.deepEqual(new Set(pasos()), new Set(["deploy"]));
  for (const [, spec] of red.pedidos) assert.deepEqual(Object.keys(spec), ["price", "capacity", "benefits", "organizerAccount"]);
  assert.deepEqual(await T.listGatePasses(event.id), []);
});

test("con la puerta: primero ella, y cada credencial de asistente nace con ella y se suma; las del equipo, como siempre", async () => {
  const event = await borrador();
  await T.chooseGate(event.id);
  const primero = await publishStep(repo, event, desplegador());
  assert.deepEqual([primero.ok, primero.deployed, primero.published, pasos()], [true, 0, false, ["pool_contract", "create_gate"]], "un paso aparte");
  const { contractId: puerta, poolContract, closesAt } = await T.getEventGate(event.id);
  const terms = red.pedidos[1][2];
  assert.deepEqual([terms.organizer, terms.closesAt * 1000, red.pedidos[1][1]], [event.organizerAccount, Date.parse(closesAt), poolContract]);
  assert.deepEqual(terms.issuer, await getEventPublicKey(event.id));
  assert.equal((await readDraft(repo, event, "es")).sponsorPays.fixed, true);

  assert.equal((await publishEvent(repo, event, desplegador())).ok, true);
  const tipos = await repo.listTicketTypes(event.id);
  const publicos = tipos.filter((t) => isPublicKind(t.credentialKind));
  assert.ok(publicos.length > 0 && publicos.length < tipos.length);
  assert.deepEqual(new Set(await T.listGatePasses(event.id)), new Set(publicos.map((t) => t.contractId)));
  const conPuerta = red.pedidos.filter(([paso, spec]) => paso === "deploy" && spec.gate);
  assert.equal(conPuerta.length, publicos.length);
  assert.ok(conPuerta.every(([, spec]) => spec.gate === puerta));
  assert.deepEqual(red.pedidos.filter(([paso]) => paso === "add_pass").map(([, gate, pass]) => [gate, pass]), publicos.map((t) => [puerta, t.contractId]));
  assert.equal(pasos().filter((p) => p === "create_gate").length, 1);
});

test("si algo falla al publicar, se reintenta desde ahí y nadie queda con una credencial fuera de la puerta", async () => {
  const event = await borrador();
  await T.chooseGate(event.id);
  red.falla.create_gate = caida();
  assert.equal((await publishStep(repo, event, desplegador())).reason, "deploy_failed");
  assert.equal((await T.getEventGate(event.id)).contractId, null);
  assert.equal((await publishStep(repo, event, desplegador())).ok, true);
  // Muchas fallas seguidas al sumarla: ninguna gasta los contratos que un borrador puede crear.
  for (let i = 0; i < 12; i++) {
    red.falla.add_pass = caida();
    assert.equal((await publishStep(repo, event, desplegador())).reason, "deploy_failed");
  }
  assert.equal(await countEventContracts(event.id), 0);
  assert.equal((await repo.getEventById(event.id)).published, false);
  assert.ok((await repo.listTicketTypes(event.id)).every((t) => !t.contractId));
  assert.equal((await publishEvent(repo, event, desplegador())).ok, true);
  assert.equal((await repo.getEventById(event.id)).published, true);
});

test("elegirla con una credencial ya preparada la prepara de nuevo, y una fecha que no sirve se dice", async () => {
  const event = await borrador();
  const [asistente] = (await repo.listTicketTypes(event.id)).filter((t) => isPublicKind(t.credentialKind));
  await repo.updateTicketType(asistente.id, { contractId: contrato() });
  await conLaOpcion(() => guardar(event, true));
  assert.equal((await repo.getTicketType(asistente.id)).contractId, null);

  await repo.updateEvent(event.id, { startsAt: "2020-01-01T09:00:00-04:00", endsAt: null });
  assert.deepEqual(await publishStep(repo, event, desplegador()), { ok: false, reason: "gate_date", detail: null });
});

test("una credencial emitida antes de publicar también nace con la puerta", async () => {
  const event = await borrador();
  await T.chooseGate(event.id);
  const tipos = await repo.listTicketTypes(event.id);
  const asistente = tipos.find((t) => isPublicKind(t.credentialKind));
  const equipo = tipos.find((t) => !isPublicKind(t.credentialKind));
  await ensureTicketTypeContract(repo, event, equipo, desplegador());
  assert.deepEqual(pasos(), ["deploy"]);
  const id = await ensureTicketTypeContract(repo, event, asistente, desplegador());
  assert.equal(await T.gateOfPass(id), (await T.getEventGate(event.id)).contractId);
});

// ---------- La entrada y el canje ----------

async function conPuerta({ pozo = false, auto = false } = {}) {
  const d = await eventoDePrueba(repo);
  const pase = contrato();
  await repo.updateTicketType(d.ticket.id, { contractId: pase });
  const event = await repo.updateEvent(d.event.id, { organizerAccount: cuenta(), published: true });
  const puerta = contrato();
  await T.chooseGate(event.id, { autoAuthorize: auto });
  await T.setGateContract(event.id, { contractId: puerta, poolContract: contrato(), closesAt: new Date(gateClosesAt(event) * 1000).toISOString() });
  await T.addGatePass(event.id, pase);
  if (pozo) {
    const auspicia = Keypair.random();
    await T.saveEventPool({ eventId: event.id, sponsor: auspicia.publicKey(), secret: auspicia.secret(), perPerson: 10_000_000n, maxPeople: 10, advance: 0n });
    await T.markEventPool(event.id, { station: 1, poolId: 7 });
  }
  const persona = async (name) => repo.getPassView((await paseDePrueba(repo, { ...d, event }, { name, account: cuenta() })).pass.id);
  const codigo = (await ensureStationCodes(event, repo)).find((s) => s.kind === "gate").code;
  const cookie = `${panelCookieName(event.slug)}=${await getOrCreateOrganizerKey(event.id)}`;
  return { ...d, event, pase, puerta, persona, codigo, cookie };
}
const puesto = { id: "gate", kind: "gate", name: "Puerta", place: null };
let n = 0;
const item = async (view, mas = {}) => ({ clientId: `reg-${++n}`, action: "checkin", passId: view.pass.id, benefitId: null, scannedAt: new Date().toISOString(), scannerId: "cel-1", qr: await qrImpreso(view.event.id, view.pass.id), ...mas });

test("cada credencial entra y canjea por donde nació, también al reenviar lo pendiente", async () => {
  const sin = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, sin);
  const comun = await repo.getPassView(pass.id);
  assert.equal((await processScanItems(repo, sin.event, puesto, [await item(comun)]))[0].status, "synced");
  const mesa = { id: sin.lunch.id, kind: "benefit", name: "Almuerzo", place: null };
  assert.equal((await processScanItems(repo, sin.event, mesa, [await item(comun, { action: "redeem", benefitId: sin.lunch.id })]))[0].status, "synced");
  assert.deepEqual(red.pedidos.map((p) => p.slice(0, 3)), [["check_in", "CPRUEBA", pass.account], ["redeem", "CPRUEBA", pass.account]]);

  red.pedidos = [];
  const d = await conPuerta();
  const ana = await d.persona("Ana");
  red.falla.admit = caida();
  const { resultado } = await capturarConsola(async () => processScanItems(repo, d.event, puesto, [await item(ana)]));
  assert.equal(resultado[0].status, "retry");
  await replayPending(repo, d.event.slug);
  const conMesa = { ...mesa, id: d.lunch.id };
  assert.equal((await processScanItems(repo, d.event, conMesa, [await item(ana, { action: "redeem", benefitId: d.lunch.id })]))[0].status, "synced");
  assert.deepEqual(red.pedidos, [["admit", d.puerta, d.pase, ana.pass.account], ["admit", d.puerta, d.pase, ana.pass.account], ["gate_redeem", d.puerta, d.pase, ana.pass.account, 0]]);
  assert.equal((await repo.getPassView(ana.pass.id)).pass.status, "checked_in");
  // Otra lectura de la misma persona es un doble, con el nombre de siempre.
  const [doble] = await processScanItems(repo, d.event, puesto, [await item(ana)]);
  assert.deepEqual([doble.status, doble.error], ["duplicate", "AlreadyCheckedIn"]);
  await assert.rejects(networkChain.checkIn(d.pase, ana.pass.account, {}), (e) => stellar.isContractError(e, "AlreadyCheckedIn"));
});

// ---------- Las lecturas con dos firmas, por la API ----------

const enPase = (passId) => ({ params: Promise.resolve({ passId }) });
const certificar = async (view, publicKey, k) => llave.POST(await pedido(`http://localhost/api/pase/${view.pass.id}/llave`, { body: { k: k ?? (await getOrCreateAccessKey(view.pass.id)), publicKey } }), enPase(view.pass.id));

/** Una lectura entera: el celular de la persona se certifica por la API y firma, y el que lee firma que la leyó. */
async function lectura(d, view, escaner, { como = view } = {}) {
  const suyo = celular();
  const { certificate } = await (await certificar(view, suyo.clave)).json();
  const qr = (await buildSignedPayload(como.pass.id, await liveGate(view), 1, suyo, certificate, Date.now()));
  const gate = await scanGate(d.event.id, null);
  const { signed } = await verifyQrSignature(qr, await getEventPublicKey(d.event.id), gate);
  const scannedAt = new Date().toISOString();
  return item(como, { qr, scannedAt, proof: await proveReading({ networkPassphrase: gate.networkPassphrase, gate: gate.contract }, signed, scannedAt, escaner) });
}
const enviar = async (ruta, body) => {
  const res = await ruta.POST(await pedido("http://localhost/api/scan", { body: { scannerId: "cel-1", ...body } }));
  return { status: res.status, ...(await res.json()) };
};
const presencia = (clientId) => getDb().one("SELECT status, code FROM presences WHERE client_id = ?", [clientId]);

test("de la puerta a la cuenta: el celular se anota al abrir, la gente entra igual, y al autorizarlo cuenta y se cobra", async () => {
  const d = await conPuerta({ pozo: true });
  const escaner = celular();
  const foto = await enviar(abrir, { code: d.codigo, scannerKey: escaner.clave });
  assert.deepEqual([foto.status, foto.gate.key, foto.gate.station], [200, "waiting", 1]);
  const [ana, beto] = [await d.persona("Ana"), await d.persona("Beto")];
  const items = [await lectura(d, ana, escaner), await lectura(d, beto, escaner)];
  const lote = await enviar(sincronizar, { token: foto.session.token, scannerKey: escaner.clave, items });
  assert.deepEqual(lote.results.map((r) => [r.status, r.error]), [["synced", null], ["synced", null]]);
  assert.deepEqual(Object.keys(lote.results[0]), ["clientId", "status", "txHash", "error"], "la respuesta es la de siempre");
  assert.equal(lote.snapshot.gate.key, "waiting");
  assert.deepEqual(pasos(), ["admit", "admit"], "sin autorizar, nada se manda a contar");

  const contexto = { params: Promise.resolve({ slug: d.event.slug }) };
  const enPanel = async (body, headers = {}) => auspicio.POST(await pedido(`http://localhost/api/admin/${d.event.slug}/auspicio`, { body, headers: { cookie: d.cookie, ...headers } }), contexto);
  const autorizar = { action: "authorize", key: escaner.clave };
  assert.equal((await enPanel(autorizar, { cookie: "" })).status, 401, "solo quien organiza");
  assert.equal((await enPanel(autorizar, { cookie: (await conPuerta()).cookie })).status, 401, "y de ese evento");
  assert.equal((await enPanel(autorizar, { origin: "https://otro.example" })).status, 403);
  assert.equal((await enPanel({ action: "authorize", key: celular().clave })).status, 404);
  assert.equal((await enPanel({ action: "borrar" })).status, 400);
  assert.equal(pasos().includes("set_key"), false);

  const res = await enPanel(autorizar);
  const { state } = await res.json();
  assert.deepEqual([res.status, state.scanners[0].status, state.scanners[0].letters], [200, "active", deviceLetters(escaner.clave)]);
  await esperar(() => pasos().includes("settle"));
  assert.deepEqual(red.pedidos.slice(-3), [["set_key", escaner.clave], ["record_many", 2], ["settle", 7]]);
  assert.deepEqual(await T.presenceCounts(d.event.id), { counted: 2, waiting: 0 });
});

test("sacar un celular de la puerta también lo retira del auspicio; el de una mesa, no", async () => {
  const d = await conPuerta({ pozo: true });
  const escaner = celular();
  await enviar(abrir, { code: d.codigo, scannerKey: escaner.clave });
  await T.setScannerTerm(d.event.id, escaner.clave, { from: new Date().toISOString(), until: "2030-01-01T00:00:00.000Z", txHash: "x" });
  const mesa = (await ensureStationCodes(d.event, repo)).find((s) => s.kind === "benefit").code;
  await enviar(abrir, { code: mesa });
  const sacar = async (code) => (await escaneres.POST(await pedido(`http://localhost/api/admin/${d.event.slug}/escaneres`, { body: { code, scannerId: "cel-1" }, headers: { cookie: d.cookie } }), { params: Promise.resolve({ slug: d.event.slug }) })).status;
  assert.equal(await sacar(mesa), 200);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await T.getScannerKey(d.event.id, escaner.clave)).status, "active");
  assert.equal(await sacar(d.codigo), 200);
  await esperar(async () => (await T.getScannerKey(d.event.id, escaner.clave)).status === "retired");
  assert.deepEqual([(await T.getScannerKey(d.event.id, escaner.clave)).status, red.pedidos], ["retired", [["set_key", escaner.clave]]]);
});

test("el QR de una persona con el número de otra se rechaza en la puerta, en la mesa y en un stand", async () => {
  const d = await conPuerta({ pozo: true, auto: true });
  const [ana, beto] = [await d.persona("Ana"), await d.persona("Beto")];
  const ajena = await lectura(d, ana, celular(), { como: beto });
  for (const [station, cambio] of [[puesto, {}], [{ id: d.lunch.id, kind: "benefit" }, { action: "redeem", benefitId: d.lunch.id }], [{ id: "nube", kind: "stand" }, { action: "visit" }]]) {
    const [r] = await processScanItems(repo, d.event, station, [{ ...ajena, ...cambio, clientId: `ajena-${++n}` }]);
    assert.deepEqual([r.status, r.error], ["rejected", "lectura sin credencial verificada"]);
  }
  assert.deepEqual(red.pedidos, []);
});

test("una lectura con una firma rota entra igual y no cuenta; una que se reintenta se guarda recién cuando entra", async () => {
  const d = await conPuerta({ pozo: true, auto: true });
  const escaner = celular();
  const ana = await lectura(d, await d.persona("Ana"), escaner);
  const { results } = await enviar(sincronizar, { code: d.codigo, scannerKey: escaner.clave, items: [{ ...ana, proof: { ...ana.proof, signature: b64(randomBytes(64)) } }] });
  assert.equal(results[0].status, "synced");
  assert.equal(await presencia(ana.clientId), null);
  for (const proof of [null, 7, { key: 1 }, { key: "x".repeat(500), signature: "y" }]) {
    const suelta = await lectura(d, await d.persona("Suelta"), escaner);
    assert.equal((await enviar(sincronizar, { code: d.codigo, items: [{ ...suelta, proof }] })).results[0].status, "synced");
  }

  const beto = await lectura(d, await d.persona("Beto"), escaner);
  red.falla.admit = caida();
  const { resultado: primera } = await capturarConsola(() => processScanItems(repo, d.event, puesto, [beto]));
  assert.deepEqual([primera[0].status, await presencia(beto.clientId)], ["retry", null]);
  // Si se contara ahora, la entrada quedaría hecha en la red y esta misma lectura volvería como un doble.
  await countPeople(d.event.id);
  assert.equal((await processScanItems(repo, d.event, puesto, [beto]))[0].status, "synced");
  await countPeople(d.event.id);
  assert.equal((await presencia(beto.clientId)).status, "counted");
});

test("si la respuesta de contar se pierde, la próxima vuelta la da por contada y cobra; repetir una vieja no cobra otra vez", async () => {
  const d = await conPuerta({ pozo: true, auto: true });
  const escaner = celular();
  const ana = await d.persona("Ana");
  const una = await lectura(d, ana, escaner);
  await processScanItems(repo, d.event, puesto, [una]);
  red.seCortaDespues = true;
  await capturarConsola(() => countPeople(d.event.id));
  assert.deepEqual([(await presencia(una.clientId)).status, pasos().includes("settle")], ["waiting", false]);
  await countPeople(d.event.id);
  assert.deepEqual([(await presencia(una.clientId)).status, pasos().filter((p) => p === "settle").length], ["counted", 1]);
  await processScanItems(repo, d.event, puesto, [await lectura(d, ana, escaner)]);
  await countPeople(d.event.id);
  assert.equal(pasos().filter((p) => p === "settle").length, 1);
});

test("dos servidores a la vez mandan una sola tanda", async () => {
  const d = await conPuerta({ pozo: true, auto: true });
  await processScanItems(repo, d.event, puesto, [await lectura(d, await d.persona("Ana"), celular())]);
  await Promise.all([countPeople(d.event.id), countPeople(d.event.id), countPeople(d.event.id)]);
  assert.deepEqual([pasos().filter((p) => p === "record_many").length, pasos().filter((p) => p === "settle").length], [1, 1]);
});

test("si dos personas entran casi a la vez, cuentan las dos aunque después no entre nadie más", async () => {
  const d = await conPuerta({ pozo: true, auto: true });
  const [una, otra] = [await lectura(d, await d.persona("Ana"), celular()), await lectura(d, await d.persona("Beto"), celular())];
  // La red todavía le está pagando a la primera cuando entra la segunda.
  const { pool } = globalThis.__rumboPresenceChain;
  const { settle } = pool;
  let pagar;
  const pagando = new Promise((r) => (pagar = r));
  pool.settle = async (...args) => {
    await pagando;
    return settle(...args);
  };
  try {
    await processScanItems(repo, d.event, puesto, [una]);
    const contando = countPeople(d.event.id);
    await esperar(() => pasos().includes("record_many"));
    await processScanItems(repo, d.event, puesto, [otra]);
    await countPeople(d.event.id);
    assert.equal((await presencia(otra.clientId)).status, "waiting", "el turno lo tiene la primera");
    pagar();
    await contando;
  } finally {
    pool.settle = settle;
  }
  assert.deepEqual([(await presencia(una.clientId)).status, (await presencia(otra.clientId)).status], ["counted", "counted"]);
  assert.deepEqual(["set_key", "record_many", "settle"].map((paso) => pasos().filter((p) => p === paso).length), [2, 2, 2]);
});

test("en el evento de muestra, lo que se cortó lo retoma quien espera su moneda, o quien abre la página del auspicio", async () => {
  const d = await conPuerta({ pozo: true, auto: true });
  const ana = await d.persona("Ana");
  const conSuCredencial = async () => (await verPase.GET(await pedido(`http://localhost/api/pase/${ana.pass.id}?k=${await getOrCreateAccessKey(ana.pass.id)}&fuente=base&guia=1`, { method: "GET" }), enPase(ana.pass.id))).json();
  const conLaPagina = () => resumeCounting(d.event.id, { pending: 0, closed: false });
  for (const [view, retomar, dice] of [[ana, conSuCredencial, "la credencial abierta"], [await d.persona("Beto"), conLaPagina, "la página del auspicio"]]) {
    // Se corta al autorizar el celular: la lectura queda guardada y nadie más la mira.
    const leida = await lectura(d, view, celular());
    await processScanItems(repo, d.event, puesto, [leida]);
    red.falla.set_key = caida();
    await capturarConsola(() => countPeople(d.event.id));
    assert.equal((await presencia(leida.clientId)).status, "waiting");
    await retomar();
    await esperar(async () => (await presencia(leida.clientId)).status === "counted");
    assert.equal((await presencia(leida.clientId)).status, "counted", dice);
  }
  // Ya contada, su credencial no vuelve a preguntarle nada a la red. Y en un evento de verdad, abrir la página no autoriza a nadie.
  red.pedidos = [];
  assert.equal((await conSuCredencial()).guide.sponsor.place, 1);
  const real = await conPuerta({ pozo: true });
  const suya = await lectura(real, await real.persona("Caro"), celular());
  await processScanItems(repo, real.event, puesto, [suya]);
  resumeCounting(real.event.id, { pending: 0, closed: false });
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual([(await presencia(suya.clientId)).status, pasos()], ["waiting", ["admit"]]);
});

test("certificar un celular pide la clave de esa credencial, y tiene su freno", async () => {
  const d = await conPuerta();
  const [ana, beto] = [await d.persona("Ana"), await d.persona("Beto")];
  const suyo = celular().clave;
  const codigo = async (res) => [res.status, (await res.json()).error];
  assert.deepEqual(await codigo(await certificar(ana, suyo, await getOrCreateAccessKey(beto.pass.id))), [404, "not_found"]);
  assert.deepEqual(await codigo(await certificar(ana, "corta")), [400, "invalid"]);
  const uno = await (await certificar(ana, suyo)).json();
  assert.match(uno.certificate, /^[A-Z2-7]{154}$/);
  assert.deepEqual(await (await certificar(ana, suyo)).json(), uno);
  for (let i = 0; i < 4; i++) assert.equal((await certificar(ana, celular().clave)).status, 200);
  assert.deepEqual(await codigo(await certificar(ana, celular().clave)), [409, "too_many"]);
  let ultimo;
  for (let i = 0; i < 30; i++) ultimo = await certificar(ana, suyo);
  assert.deepEqual([ultimo.status, Number(ultimo.headers.get("retry-after")) > 0], [429, true]);
  assert.equal((await certificar(beto, celular().clave)).status, 200, "el freno es de cada credencial");
  const sin = await eventoDePrueba(repo);
  assert.deepEqual(await codigo(await certificar({ pass: (await paseDePrueba(repo, sin)).pass }, suyo)), [409, "no_gate"]);
});

test("por más celulares que se anoten, en una hora entran cien por evento", async () => {
  const d = await conPuerta({ pozo: true });
  for (let i = 0; i < 130; i++) {
    const clave = celular().clave;
    if (await T.noteScannerKey(d.event.id, clave, "cel")) await T.setScannerTerm(d.event.id, clave, { from: new Date().toISOString(), until: new Date().toISOString(), txHash: "x" });
  }
  assert.equal((await T.listScannerKeys(d.event.id)).length, 100);
});

// ---------- Abrir el pozo ----------

const MONTOS = { perPerson: "1,5", maxPeople: 20, advance: "10" };
const rapido = { settleMs: 5 };

test("abrir el pozo: la cuenta con su plata, su puesto y el depósito, una sola vez", async () => {
  const d = await conPuerta();
  assert.deepEqual(await openEventPool(d.event, MONTOS), { ok: true });
  assert.deepEqual(pasos(), ["fund", "open_station", "open"]);
  const { sponsor } = await T.getEventPool(d.event.id);
  assert.deepEqual(red.pedidos[0], ["fund", sponsor, 30]);
  assert.deepEqual(red.pedidos[2][2], { gate: d.puerta, station: 1, perPerson: 15_000_000n, maxPeople: 20, advance: 100_000_000n });
  assert.equal((await scanGate(d.event.id, {})).station, 1);
  assert.deepEqual(await openEventPool(d.event, MONTOS), { ok: true });
  assert.equal(red.pedidos.length, 3, "volver a pedirlo no hace nada");
  assert.deepEqual(await T.ownPool(d.puerta, sponsor), { eventId: d.event.id, autoAuthorize: false, paidTx: null, heldBy: "server" });
  assert.equal(await T.ownPool(d.puerta, cuenta()), null, "un pozo que abrió otra persona en la misma puerta");
});

test("dos pestañas a la vez abren uno solo", async () => {
  const d = await conPuerta();
  const [una, otra] = await Promise.all([openEventPool(d.event, MONTOS), openEventPool(d.event, MONTOS)]);
  assert.deepEqual([una, otra].map((r) => r.error ?? "ok").sort(), ["busy", "ok"]);
  assert.equal(pasos().filter((p) => p === "open").length, 1);
});

test("los montos se revisan antes de tocar nada", async () => {
  const d = await conPuerta();
  for (const malo of [{}, { ...MONTOS, perPerson: "0" }, { ...MONTOS, perPerson: "-1" }, { ...MONTOS, perPerson: "1.555" }, { ...MONTOS, perPerson: 1 }, { ...MONTOS, maxPeople: 0 }, { ...MONTOS, maxPeople: 1.5 }, { ...MONTOS, maxPeople: "20" }, { ...MONTOS, maxPeople: 67 }, { ...MONTOS, advance: "30.01" }, { ...MONTOS, advance: "" }]) {
    assert.deepEqual(await openEventPool(d.event, malo), { ok: false, error: "amounts" }, JSON.stringify(malo));
  }
  const muchos = { ...MONTOS, maxPeople: 200 };
  assert.deepEqual(await openEventPool(d.event, muchos), { ok: false, error: "amounts" }, "desde el panel, hasta cien");
  red.linea = false;
  assert.deepEqual(await openEventPool(d.event, MONTOS), { ok: false, error: "organizer" });
  assert.deepEqual([red.pedidos, await T.getEventPool(d.event.id)], [[], null]);
  assert.deepEqual(await openEventPool((await eventoDePrueba(repo)).event, MONTOS), { ok: false, error: "no_gate" });
});

test("si no se consigue la plata se puede probar con menos, con la misma cuenta", async () => {
  const d = await conPuerta();
  red.falla.fund = new UsdcUnavailable("no_path", "nadie vende");
  const { resultado } = await capturarConsola(() => openEventPool(d.event, MONTOS));
  assert.deepEqual(resultado, { ok: false, error: "usdc" });
  const { sponsor } = await T.getEventPool(d.event.id);
  assert.equal((await sponsorshipState(d.event.id, { chain: false })).status, "opening");
  assert.deepEqual(await openEventPool(d.event, { perPerson: "1", maxPeople: 5, advance: "0" }), { ok: true });
  assert.deepEqual(red.pedidos.at(-3), ["fund", sponsor, 5]);
  assert.equal(red.pedidos.at(-1)[2].maxPeople, 5);
});

test("si se corta después de depositar, no se deposita ni se compra de nuevo", async () => {
  const d = await conPuerta();
  red.depositoEntraYSeCorta = true;
  await capturarConsola(() => openEventPool(d.event, MONTOS));
  red.depositoEntraYSeCorta = false;
  assert.equal(T.isOpen(await T.getEventPool(d.event.id)), false);
  // Los montos ya no se cambian: el depósito salió con los de antes.
  assert.deepEqual(await openEventPool(d.event, { perPerson: "2", maxPeople: 2, advance: "0" }, rapido), { ok: true });
  const pool = await T.getEventPool(d.event.id);
  assert.deepEqual([pool.poolId, pool.maxPeople], [9, 20]);
  assert.deepEqual(pasos(), ["fund", "open_station", "open", "opened_by"]);
});

test("si el depósito no entró, se manda otro sin comprar más plata ni abrir otro puesto", async () => {
  for (const comoTermino of ["failed", "missing"]) {
    const d = await conPuerta();
    red.pedidos = [];
    red.siNoEsta = comoTermino;
    red.falla.open = caida();
    await capturarConsola(() => openEventPool(d.event, MONTOS));
    assert.deepEqual(await openEventPool(d.event, {}, rapido), { ok: true });
    assert.deepEqual(pasos().filter((p) => p !== "opened_by"), ["fund", "open_station", "open", "open"], comoTermino);
  }
});

test("si quien organiza no puede cobrar, se dice eso", async () => {
  const d = await conPuerta();
  red.falla.open = new ContractError("Error(Contract, #207)", 207);
  const { resultado } = await capturarConsola(() => openEventPool(d.event, MONTOS));
  assert.deepEqual(resultado, { ok: false, error: "organizer" });
});

// ---------- Lo que se muestra ----------

const UNO = 10_000_000n;
function pozoEnLaRed(d, { gente, pagado }) {
  poolNetwork.wasmHash = async () => POOL_WASM;
  poolNetwork.read = async (contract, method) => {
    if (red.sinRed) throw caida();
    if (method === "config") return { asset: contrato(), gate_wasm: Buffer.from(GATE_WASM, "hex") };
    if (method === "station") return { count: gente };
    return { sponsor: cuenta(), organizer: cuenta(), gate: d.puerta, station: 1, per_person: UNO, max_people: 10, advance: 0n, people: 0, released: BigInt(pagado) * UNO, refunded: 0n, closed: false, closes_at: 1_900_000_000n };
  };
}

test("el panel muestra lo que dice la red, y si quedó algo sin cobrar lo cobra", async () => {
  const d = await conPuerta({ pozo: true });
  const ver = async (slug = d.event.slug, cookie = d.cookie) => (await auspicio.GET(await pedido(`http://localhost/api/admin/${slug}/auspicio`, { method: "GET", headers: { cookie } }), { params: Promise.resolve({ slug }) })).json();
  pozoEnLaRed(d, { gente: 3, pagado: 3 });
  const { state } = await ver();
  assert.deepEqual([state.status, state.numbers.people, state.numbers.released, state.numbers.refund, state.terms], ["open", 3, 3, 7, { perPerson: 1, maxPeople: 10, advance: 0 }]);
  assert.match(state.path, /^\/pozo\/C[A-Z2-7]{55}\/7$/);
  assert.ok(!JSON.stringify(state).includes((await T.sponsorSecret(d.event.id))));
  assert.deepEqual(red.pedidos, []);
  pozoEnLaRed(d, { gente: 4, pagado: 3 });
  assert.equal((await ver()).state.numbers.pending, 1);
  await esperar(() => pasos().includes("settle"));
  assert.deepEqual(red.pedidos, [["settle", 7]]);

  // Contar se cortó y nadie más leyó: lo retoma quien mira el panel. Lo que espera autorización se dice aparte.
  const [escaner, otro] = [celular(), celular()];
  const [una, dos] = [await lectura(d, await d.persona("Ana"), escaner), await lectura(d, await d.persona("Beto"), otro)];
  await processScanItems(repo, d.event, puesto, [una, dos]);
  await T.setScannerTerm(d.event.id, escaner.clave, { from: new Date().toISOString(), until: "2030-01-01T00:00:00.000Z", txHash: "x" });
  red.claves.add(escaner.clave);
  red.falla.record_many = caida();
  await capturarConsola(() => countPeople(d.event.id));
  pozoEnLaRed(d, { gente: 4, pagado: 4 });
  const cortada = (await ver()).state;
  assert.deepEqual([cortada.counting, cortada.waiting], [1, 1]);
  await esperar(async () => (await presencia(una.clientId)).status === "counted");
  assert.deepEqual([(await presencia(una.clientId)).status, (await presencia(dos.clientId)).status], ["counted", "waiting"]);

  red.sinRed = true;
  const { resultado } = await capturarConsola(() => eventPoolNumbers(d.event.id));
  assert.deepEqual([resultado.view, resultado.path], [null, state.path]);
  const sin = await eventoDePrueba(repo);
  assert.deepEqual(await ver(sin.event.slug, `${panelCookieName(sin.event.slug)}=${await getOrCreateOrganizerKey(sin.event.id)}`), { state: null });
  assert.equal(await eventPoolNumbers(sin.event.id), null);
});
