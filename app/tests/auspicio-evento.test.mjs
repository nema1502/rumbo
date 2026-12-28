// Quien auspicia un evento de verdad con la llave en su celular: el enlace que le manda quien organiza, la plata, y los celulares de la
// puerta. Lo que manda: con esa plata puesta el panel no puede autorizar a nadie, el servidor no tiene con qué firmar, y el enlace solo
// no alcanza. Para quien no invita a nadie, todo sigue como antes.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { beforeEach, test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { capturarConsola, entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";
import { contratoNuevo, redDeAuspicio } from "./lib/red-de-auspicio.mjs";

entornoDePrueba();
process.env.STELLAR_SPONSOR_SECRET = Keypair.random().secret();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { ContractError, getTestAsset, walletChain } = await import("../src/server/stellar.ts");
const { GATE_WASM, POOL_WASM } = await import("../src/server/pozo.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { panelCookieName } = await import("../src/server/panel-sesion.ts");
const { getEventPublicKey } = await import("../src/server/qr-keys.ts");
const { gateClosesAt } = await import("../src/server/presencia/contrato.ts");
const T = await import("../src/server/presencia/tablas.ts");
const { authorizeScanner, countPeople, noteReading, retirePhone } = await import("../src/server/presencia/contar.ts");
const { certifyPhone, liveGate, registerScanner, scanGate } = await import("../src/server/presencia/puerta.ts");
const { payerAddress } = await import("../src/server/presencia/celular/fondo.ts");
const { deviceLetters, proveReading } = await import("../src/lib/presencia-lectura.ts");
const { buildSignedPayload } = await import("../src/lib/qr-live.ts");
const { verifyQrSignature } = await import("../src/lib/qr-verify.ts");
const { SponsorFailed, createEventSponsor } = await import("../src/lib/sponsor/event.ts");
const { accountOf } = await import("../src/lib/sponsor/phone-keys.ts");
const { ownershipMessage } = await import("../src/lib/sponsor/ownership.ts");
const { askForCall, signRequest } = await import("../src/lib/sponsor/signing.ts");
const { gestureOf } = await import("../src/components/sponsor/seat/seat-view.ts");
const panel = await import("../src/app/api/admin/[slug]/auspicio/route.ts");
const enlace = await import("../src/app/api/auspiciar/[token]/route.ts");

const repo = getRepo();
let red;
let usdcDe;
walletChain.hasTestTrustline = async () => true;
beforeEach(() => {
  const de = redDeAuspicio({ ContractError, POOL_WASM, GATE_WASM, asset: getTestAsset() });
  ({ red, usdcDe } = de);
  globalThis.__rumboPresenceChain = de.chain;
  globalThis.__rumboLimiters = undefined;
  red.cuentas.set(payerAddress(), { sequence: 1n, usdc: 10_000n * 10_000_000n });
});
const cuantos = (paso) => red.pedidos.filter((p) => p === paso).length;
const esperar = async (listo) => {
  for (let i = 0; i < 200 && !(await listo()); i++) await new Promise((r) => setTimeout(r, 10));
};
const b64 = (bytes) => Buffer.from(bytes).toString("base64url");
const llave = (k = Keypair.random()) => ({ k, publicKey: new Uint8Array(k.rawPublicKey()), clave: b64(k.rawPublicKey()), sign: async (m) => new Uint8Array(k.sign(Buffer.from(m))) });
const celular = () => {
  const propia = llave();
  return { account: accountOf(propia.publicKey), sign: propia.sign, reader: llave(), saved: true };
};
const falla = async (promesa, error) => assert.rejects(promesa, (e) => e instanceof SponsorFailed && (assert.equal(e.error, error), true));

/** Un evento publicado con su puerta, y su panel. */
async function evento({ auto = false } = {}) {
  const d = await eventoDePrueba(repo);
  const pase = contratoNuevo();
  await repo.updateTicketType(d.ticket.id, { contractId: pase });
  const organiza = Keypair.random().publicKey();
  const event = await repo.updateEvent(d.event.id, { organizerAccount: organiza, published: true });
  const [puerta, pozos] = [contratoNuevo(), contratoNuevo()];
  const cierra = gateClosesAt(event);
  await T.chooseGate(event.id, { autoAuthorize: auto });
  await T.setGateContract(event.id, { contractId: puerta, poolContract: pozos, closesAt: new Date(cierra * 1000).toISOString() });
  await T.addGatePass(event.id, pase);
  red.puertas.set(puerta, { cierra, organiza, puestos: [{ admin: organiza, count: 0 }], claves: new Map(), vistas: new Set() });
  red.cuentas.set(organiza, { sequence: 1n, usdc: 0n });
  const cookie = `${panelCookieName(event.slug)}=${await getOrCreateOrganizerKey(event.id)}`;
  const contexto = { params: Promise.resolve({ slug: event.slug }) };
  const url = `http://localhost/api/admin/${event.slug}/auspicio`;
  return {
    ...d, event, pase, puerta, organiza,
    async enPanel(body) {
      const res = await panel.POST(await pedido(url, { body, headers: { cookie } }), contexto);
      return { status: res.status, ...(await res.json()) };
    },
    verPanel: async () => (await (await panel.GET(await pedido(url, { method: "GET", headers: { cookie } }), contexto)).json()).state,
  };
}
const MONTOS = { perPerson: "2", maxPeople: 10, advance: "4" };

/** Un celular que abre ese enlace, hablando con la ruta de verdad. `miente` le cambia al servidor lo que contesta. */
async function abrir(token, keys = celular(), miente = (respuesta) => respuesta) {
  const params = { params: Promise.resolve({ token }) };
  const primera = await (await enlace.GET(await pedido(`http://localhost/api/auspiciar/${token}`, { method: "GET" }), params)).json();
  const pedir = async (body) => {
    const proof = b64(await keys.sign(ownershipMessage(primera.deal.gate)));
    const res = await enlace.POST(await pedido(`http://localhost/api/auspiciar/${token}`, { body: { account: keys.account, proof, reader: keys.reader.clave, shown: primera.deal, ...body } }), params);
    return { status: res.status, ...(await res.json()) };
  };
  /** Firma esos pasos de los que le dieron a firmar, y los manda. */
  const firmar = async ({ sign, deal }, pasos) => {
    const mostrado = { deal, account: keys.account, station: null };
    return pedir({ action: "sign", signed: await Promise.all(sign.filter((r) => pasos.includes(r.step)).map((r) => signRequest(r, mostrado, keys.sign))) });
  };
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    const res = await enlace.POST(await pedido(`http://localhost${url}`, { body }), params);
    return Response.json(miente(await res.json(), body), { status: res.status });
  };
  return { keys, primera, pedir, firmar, desde: createEventSponsor({ token, eventId: primera.event?.id, deal: primera.deal, keys, fetchImpl, wait: async () => undefined }) };
}
/** Invita, y quien auspicia pone la plata. */
async function auspiciado(montos = MONTOS) {
  const d = await evento();
  const { state } = await d.enPanel({ action: "invite", ...montos });
  const quien = await abrir(state.invite.path.split("/").pop());
  await quien.desde.deposit();
  return { ...d, ...quien, token: state.invite.path.split("/").pop() };
}

let n = 0;
/** El celular de una persona muestra su QR y uno de la puerta lo lee, con las dos firmas. `en`: dentro de cuántos milisegundos. */
async function leer(d, escaner, name = "Ana", en = 0) {
  const { pass } = await paseDePrueba(repo, d, { name, account: Keypair.random().publicKey() });
  const view = await repo.getPassView(pass.id);
  const suyo = llave();
  const { certificate } = await certifyPhone(view, suyo.clave);
  const puerta = await liveGate(view);
  const qr = await buildSignedPayload(pass.id, puerta, puerta.station, suyo, certificate, Date.now());
  const gate = await scanGate(d.event.id, null);
  const { signed } = await verifyQrSignature(qr, await getEventPublicKey(d.event.id), gate);
  const scannedAt = new Date(Date.now() + en).toISOString();
  const proof = await proveReading({ networkPassphrase: gate.networkPassphrase, gate: gate.contract }, signed, scannedAt, escaner);
  await noteReading(d.event.id, { clientId: `lee-${++n}`, passId: pass.id, scannedAt, scannerId: "cel", proof }, signed);
  return `lee-${n}`;
}
const estado = async (clientId) => (await getDb().one("SELECT status FROM presences WHERE client_id = ?", [clientId])).status;

test("quien organiza manda un enlace, quien auspicia pone la plata desde su celular, y el servidor no tiene esa llave", async () => {
  const d = await evento();
  const { status, state } = await d.enPanel({ action: "invite", ...MONTOS });
  assert.deepEqual([status, state.status, state.authorizedBy, state.invite.taken, state.terms], [200, "none", "sponsor", false, { perPerson: 2, maxPeople: 10, advance: 4 }]);
  assert.match(state.invite.path, /^\/auspiciar\/[\w-]{22}$/);
  const { desde, keys, primera } = await abrir(state.invite.path.split("/").pop());
  assert.deepEqual([primera.event.name, primera.state.phase, primera.state.deposit, primera.deal.perPerson, primera.deal.advance], [d.event.name, "invited", 20, "2", "4"]);
  assert.ok(!JSON.stringify(primera).includes("CPRUEBA") && primera.event.organizerAccount === undefined);

  await desde.deposit();
  const { state: puesta } = desde.view;
  assert.deepEqual([puesta.phase, puesta.isMine, puesta.account, puesta.numbers.released, puesta.numbers.refund], ["open", true, keys.account, 4, 16]);
  assert.deepEqual([usdcDe(keys.account), usdcDe(d.organiza)], [0, 4]);
  assert.deepEqual([cuantos("setKey"), cuantos("fund"), cuantos("openStation")], [0, 0, 0], "ni autoriza a nadie, ni existe la cuenta de prueba");

  const pool = await T.getEventPool(d.event.id);
  assert.deepEqual([T.isOpen(pool), pool.heldBy, pool.sponsor, pool.station], [true, "phone", keys.account, 1]);
  assert.equal((await getDb().one("SELECT sponsor_secret FROM event_pools WHERE event_id = ?", [d.event.id])).sponsor_secret, null);
  await assert.rejects(T.sponsorSecret(d.event.id), /en su celular/);
  assert.equal((await T.ownPool(d.puerta, keys.account)).heldBy, "phone");
  const ahora = await d.verPanel();
  assert.deepEqual([ahora.status, ahora.authorizedBy, ahora.numbers.released, ahora.path], ["open", "sponsor", 4, puesta.path]);
});

test("los celulares de la puerta los autoriza quien auspicia: ni el panel ni el servidor pueden", async () => {
  const d = await auspiciado();
  const escaner = llave();
  await registerScanner(d.event.id, escaner.clave, "cel-1", "1.1.1.1");
  const { key, sponsorDecides } = await scanGate(d.event.id, { scannerKey: escaner.clave });
  assert.deepEqual([key, sponsorDecides], ["waiting", true], "el escáner dice que las letras van a quien auspicia");
  const una = await leer(d, escaner, "Ana");
  await countPeople(d.event.id);
  assert.equal(await estado(una), "waiting");

  for (const action of ["authorize", "retire"]) {
    const { status, error } = await d.enPanel({ action, key: escaner.clave });
    assert.deepEqual([status, error], [409, "sponsor"]);
  }
  assert.deepEqual(await authorizeScanner(d.event.id, escaner.clave), { ok: false, error: "sponsor" });
  await retirePhone(d.event.id, "cel-1");
  assert.deepEqual([cuantos("setKeyDelServidor"), cuantos("setKey"), await estado(una)], [0, 0, "waiting"]);

  await d.desde.refresh();
  assert.deepEqual([d.desde.view.state.phones, d.desde.view.state.waiting], [[{ key: escaner.clave, status: "waiting", letters: deviceLetters(escaner.clave) }], 1]);
  await d.desde.setPhone(escaner.clave, true);
  assert.equal(d.desde.view.state.phones[0].status, "active");
  await esperar(async () => (await estado(una)) === "counted");
  // Cuenta también a quien había leído antes. El anticipo es a cuenta: con dos personas todavía no se paga de más.
  assert.equal(await estado(una), "counted");
  for (const quien of ["Beto", "Caro"]) await leer(d, escaner, quien);
  await countPeople(d.event.id);
  await d.desde.refresh();
  assert.deepEqual([d.desde.view.state.numbers.people, d.desde.view.state.numbers.released, usdcDe(d.organiza)], [3, 6, 6]);

  await d.desde.setPhone(escaner.clave, false);
  assert.equal(d.desde.view.state.phones[0].status, "retired");
  const tarde = await leer(d, escaner, "Dani", 2000);
  await countPeople(d.event.id);
  assert.equal(await estado(tarde), "invalid");
  // Y puede volver a contar.
  await d.desde.setPhone(escaner.clave, true);
  assert.equal(d.desde.view.state.phones[0].status, "active");
});

test("el enlace es del primer celular que lo toma: quien organiza también lo tiene, y no le alcanza", async () => {
  const d = await auspiciado();
  const escaner = llave();
  await registerScanner(d.event.id, escaner.clave, "cel-1", "1.1.1.1");
  const otro = await abrir(d.token);
  assert.equal(await otro.desde.resume(), false);
  assert.deepEqual([otro.desde.view.state.phase, otro.desde.view.state.isMine, otro.desde.view.state.phones], ["open", false, []], "mira, y no ve los celulares");
  await falla(otro.desde.deposit(), "taken");
  await falla(otro.desde.setPhone(escaner.clave, true), "taken");
  assert.equal((await otro.pedir({ action: "sign", signed: [{ step: "phone", key: escaner.clave, signature: b64(randomBytes(64)) }] })).error, "taken");

  // Con la cuenta de quien auspicia y sin su llave: la prueba no es suya, y la firma tampoco.
  const { account } = d.keys;
  assert.equal((await otro.pedir({ action: "look", account })).error, "signature");
  const { sign } = await d.pedir({ action: "phone", key: escaner.clave, counts: true });
  assert.deepEqual([sign.length, (await d.pedir({ action: "sign", signed: [{ step: "phone", key: escaner.clave, signature: b64(randomBytes(64)) }] })).error], [1, "signature"]);
  assert.equal(cuantos("setKey"), 0);

  // El enlace de otro evento no sirve para este, ni uno inventado para ninguno.
  const ajeno = await evento();
  const { state } = await ajeno.enPanel({ action: "invite", ...MONTOS });
  const cruzado = await abrir(state.invite.path.split("/").pop(), d.keys);
  assert.equal((await cruzado.pedir({ action: "phone", key: escaner.clave, counts: true })).error, "taken");
  assert.equal((await d.pedir({ action: "phone", key: llave().clave, counts: true })).error, "bad_request", "un celular que nadie vio");
  const nada = await enlace.POST(await pedido("http://localhost/x", { body: { action: "look" } }), { params: Promise.resolve({ token: "A".repeat(22) }) });
  assert.deepEqual([nada.status, (await nada.json()).error], [404, "closed"]);
});

test("las seis letras las saca el celular de la llave que va a firmar: un servidor que miente no hace autorizar otro", async () => {
  const d = await evento();
  const { state } = await d.enPanel({ action: "invite", ...MONTOS });
  const [bueno, intruso] = [llave(), llave()];
  let miente = false;
  // Muestra solo la llave del intruso, con las letras del celular que está de verdad en la puerta.
  const quien = await abrir(state.invite.path.split("/").pop(), celular(), (r) => {
    if (miente) r.state.phones = [{ key: intruso.clave, status: "waiting", letters: deviceLetters(bueno.clave) }];
    return r;
  });
  await quien.desde.deposit();
  for (const [k, n] of [[bueno, 1], [intruso, 2]]) await registerScanner(d.event.id, k.clave, `cel-${n}`, `1.1.1.${n}`);
  miente = true;
  await quien.desde.refresh();
  const { phone } = gestureOf(quien.desde.view.state, false, new Set());
  assert.deepEqual([phone.key, phone.letters], [intruso.clave, deviceLetters(intruso.clave)], "se comparan las letras de lo que se firma");
  assert.notEqual(phone.letters, deviceLetters(bueno.clave));
});

test("con cada toque se firma solo lo de ese toque: si el servidor agrega otro paso, no se firma ninguno", async () => {
  const d = await evento();
  const { state } = await d.enPanel({ action: "invite", ...MONTOS });
  let agrega = null;
  const mandado = [];
  const quien = await abrir(state.invite.path.split("/").pop(), celular(), (r, body) => {
    if (body.action === "sign") mandado.push(...body.signed.map(({ step }) => step));
    if (agrega && r.sign.length > 0) r.sign.push(...agrega(r));
    return r;
  });
  const propio = (r) => [{ deal: r.deal, account: quien.keys.account, station: r.state.station }, { nonce: 77n, validUntil: red.ledger + 50 }];
  await quien.desde.deposit();
  assert.deepEqual(mandado.splice(0).sort(), ["deposit", "money", "station"]);
  const escaner = llave();
  await registerScanner(d.event.id, escaner.clave, "cel-1", "1.1.1.1");
  for (const paso of ["deposit", "station"]) {
    agrega = (r) => [askForCall(paso, ...propio(r))];
    await falla(quien.desde.setPhone(escaner.clave, true), "wont_sign");
  }
  assert.deepEqual([mandado, cuantos("setKey")], [[], 0]);
  agrega = null;
  await quien.desde.setPhone(escaner.clave, true);
  assert.deepEqual([mandado, quien.desde.view.state.phones[0].status], [["phone"], "active"]);
});

test("si quien organiza cambia los montos con la página abierta, no se firma ni se toma el enlace: al volver a mirar, entra", async () => {
  const d = await evento();
  const { state } = await d.enPanel({ action: "invite", ...MONTOS });
  const token = state.invite.path.split("/").pop();
  const quien = await abrir(token);
  await d.enPanel({ action: "invite", perPerson: "1", maxPeople: 5, advance: "0" });
  await falla(quien.desde.deposit(), "changed");
  assert.deepEqual([(await quien.pedir({ action: "start", shown: undefined })).error, cuantos("createAccount")], ["changed", 0]);
  const otra = await d.enPanel({ action: "invite", perPerson: "1", maxPeople: 4, advance: "0" });
  assert.deepEqual([otra.status, otra.state.invite.taken], [200, false], "y quien organiza los puede volver a corregir");
  const vuelve = await abrir(token, quien.keys);
  await vuelve.desde.deposit();
  assert.deepEqual([vuelve.desde.view.state.phase, vuelve.desde.view.state.deposit, usdcDe(quien.keys.account)], ["open", 4, 0]);
});

test("los montos se cambian hasta que alguien toma el enlace, y se puede volver a la cuenta de prueba", async () => {
  const d = await evento();
  for (const malo of [{}, { ...MONTOS, perPerson: "0" }, { ...MONTOS, maxPeople: 60 }]) assert.deepEqual([(await d.enPanel({ action: "invite", ...malo })).status], [400]);
  const { state } = await d.enPanel({ action: "invite", ...MONTOS });
  const otra = await d.enPanel({ action: "invite", perPerson: "1", maxPeople: 5, advance: "0" });
  assert.deepEqual([otra.state.invite.path, otra.state.terms.perPerson], [state.invite.path, 1], "el enlace que se mandó sigue siendo ese");
  assert.deepEqual((({ status, error }) => [status, error])(await d.enPanel({ action: "open", ...MONTOS })), [409, "invited"], "o la pone una cuenta de prueba, o quien auspicia");

  const quien = await abrir(state.invite.path.split("/").pop());
  assert.equal((await quien.pedir({ action: "start" })).state.phase, "signing");
  assert.equal((await d.verPanel()).invite.taken, true);
  assert.equal((await d.enPanel({ action: "invite", ...MONTOS })).error, "taken", "ya lo está firmando");
  assert.equal((await d.enPanel({ action: "uninvite" })).state.invite, null);
  await falla(quien.desde.deposit(), "closed");
  assert.equal(red.pozos.length, 0);

  // Sin invitar a nadie, como siempre: con la cuenta de prueba, y los celulares los autoriza el panel.
  const { state: abierto } = await d.enPanel({ action: "open", perPerson: "1", maxPeople: 5, advance: "0" });
  assert.deepEqual([abierto.status, abierto.authorizedBy, abierto.invite], ["open", "panel", null]);
  const escaner = llave();
  await registerScanner(d.event.id, escaner.clave, "cel-1", "1.1.1.1");
  assert.equal((await scanGate(d.event.id, { scannerKey: escaner.clave })).sponsorDecides, undefined);
  assert.equal((await d.enPanel({ action: "authorize", key: escaner.clave })).state.scanners[0].status, "active");
  assert.equal((await d.enPanel({ action: "invite", ...MONTOS })).error, "taken", "con la plata puesta ya no");
  assert.equal((await (await evento({ auto: true })).enPanel({ action: "invite", ...MONTOS })).error, "no_gate", "el de muestra no cambia");
});

test("invitar, tomar el enlace y volver a invitar tiene un tope: así nadie vacía lo que reparte el servidor", async () => {
  const d = await evento();
  /** Un celular que toma el enlace, pide la plata y no la deposita. */
  const seLaLleva = async () => {
    const { state } = await d.enPanel({ action: "invite", ...MONTOS });
    const quien = await abrir(state.invite.path.split("/").pop());
    const falta = await quien.pedir({ action: "start" });
    if (!falta.error) assert.equal((await quien.firmar(falta, ["money"])).error, undefined);
    await d.enPanel({ action: "uninvite" });
    return falta.error;
  };
  const dijo = [];
  for (let i = 0; i < 8; i++) dijo.push(await seLaLleva());
  assert.deepEqual(dijo, [...Array(6).fill(undefined), "too_many", "too_many"]);
  assert.deepEqual([cuantos("createAccount"), cuantos("money")], [6, 6], "ni una cuenta ni un USDC de más");
  const otro = await auspiciado();
  assert.equal(otro.desde.view.state.phase, "open", "el tope es de cada evento");
});

test("con la red cayéndose, quien ya tomó el enlace puede insistir las veces que haga falta", async () => {
  const d = await evento();
  const { state } = await d.enPanel({ action: "invite", ...MONTOS });
  const quien = await abrir(state.invite.path.split("/").pop());
  await capturarConsola(async () => {
    for (let i = 0; i < 9; i++) {
      red.falla.money = new Error("fetch failed");
      assert.equal((await quien.firmar(await quien.pedir({ action: "start" }), ["money"])).error, "network");
    }
    await quien.desde.deposit();
  });
  assert.deepEqual([quien.desde.view.state.phase, red.pozos.length], ["open", 1]);
});

test("con la plata puesta el enlace no se corta, y si se corta la red al depositar no se pone dos veces", async () => {
  const d = await evento();
  const { state } = await d.enPanel({ action: "invite", ...MONTOS });
  const quien = await abrir(state.invite.path.split("/").pop());
  red.corta.add("deposit");
  await capturarConsola(() => quien.desde.deposit());
  assert.deepEqual([quien.desde.view.state.phase, red.pozos.length, cuantos("money"), (await getDb().all("SELECT * FROM event_pools WHERE event_id = ?", [d.event.id])).length], ["open", 1, 1, 1]);
  assert.equal((await d.enPanel({ action: "uninvite" })).error, "taken");
  assert.equal((await abrir(state.invite.path.split("/").pop(), quien.keys)).primera.state.phase, "open", "recargar es seguir ahí");
});

test("cuando la puerta cierra, lo que sobró vuelve a la cuenta de quien auspició", async () => {
  const d = await auspiciado({ perPerson: "1", maxPeople: 5, advance: "0" });
  assert.equal((await d.pedir({ action: "close" })).error, "bad_request", "antes de la fecha no");
  const escaner = llave();
  await registerScanner(d.event.id, escaner.clave, "cel-1", "1.1.1.1");
  await d.desde.setPhone(escaner.clave, true);
  await leer(d, escaner);
  await countPeople(d.event.id);
  red.puertas.get(d.puerta).cierra = Math.floor(Date.now() / 1000) - 5;
  await d.desde.close();
  assert.deepEqual([d.desde.view.state.phase, d.desde.view.state.numbers.refund, usdcDe(d.keys.account), usdcDe(d.organiza)], ["closed", 4, 4, 1]);
  await d.desde.close();
  assert.equal(usdcDe(d.keys.account), 4);
});
