// El juego de /auspiciar de punta a punta, con el celular y el servidor de verdad y una red de mentira que comprueba firmas, números y
// montos como los contratos. Lo que importa: la llave no sale del celular, un corte o dos pestañas no depositan dos veces, y nadie suma
// a una persona sin el celular de quien juega.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, mock, test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR, MOTOR, capturarConsola, entornoDePrueba, pedido } from "./lib/entorno.mjs";
import { contratoNuevo, redDeAuspicio } from "./lib/red-de-auspicio.mjs";

entornoDePrueba();
process.env.STELLAR_SPONSOR_SECRET = Keypair.random().secret();
const { getDb } = await import("../src/server/base/index.ts");
const { ContractError, getTestAsset } = await import("../src/server/stellar.ts");
const { GATE_WASM, POOL_WASM, readPool } = await import("../src/server/pozo.ts");
const { ensurePractice } = await import("../src/server/presencia/celular/armar-practica.ts");
const { practiceCrowd, practiceEvent } = await import("../src/server/presencia/celular/practica.ts");
const { payerAddress } = await import("../src/server/presencia/celular/fondo.ts");
const { stepsOf } = await import("../src/server/presencia/celular/tablas.ts");
const { SponsorFailed, createGame } = await import("../src/lib/sponsor/game.ts");
const { accountOf, hasSponsorKeys, sponsorKeys } = await import("../src/lib/sponsor/phone-keys.ts");
const { ownershipMessage } = await import("../src/lib/sponsor/ownership.ts");
const { proveReading } = await import("../src/lib/presencia-lectura.ts");
const { verifyQrSignature } = await import("../src/lib/qr-verify.ts");
const ruta = await import("../src/app/api/auspiciar/route.ts");

let red;
let usdcDe;
globalThis.__rumboProvisioner = { deploy: async () => contratoNuevo() };
function redNueva() {
  const de = redDeAuspicio({ ContractError, POOL_WASM, GATE_WASM, asset: getTestAsset() });
  ({ red, usdcDe } = de);
  globalThis.__rumboPresenceChain = de.chain;
}
redNueva();
await ensurePractice();
/** El evento de práctica es el mismo para todas; la red, no: cada prueba empieza con quien organiza sin cobrar y con qué repartir. */
beforeEach(async () => {
  redNueva();
  globalThis.__rumboLimiters = undefined;
  delete process.env.RUMBO_SPONSOR_GAMES_PER_DAY;
  const { event } = await practiceEvent();
  const { deal } = await (await ruta.GET()).json();
  const organiza = event.organizerAccount;
  red.puertas.set(deal.gate, { cierra: deal.closesAt, organiza, puestos: [{ admin: organiza, count: 0 }], claves: new Map(), vistas: new Set() });
  red.cuentas.set(organiza, { sequence: 1n, usdc: 0n });
  red.cuentas.set(payerAddress(), { sequence: 1n, usdc: 5_000n * 10_000_000n });
});
const cuantos = (paso) => red.pedidos.filter((p) => p === paso).length;
const esperar = async (listo) => {
  for (let i = 0; i < 300 && !listo(); i++) await new Promise((r) => setTimeout(r, 10));
};
const callado = async (fn) => (await capturarConsola(fn)).resultado;

/** Las llaves de un celular, con las semillas a mano para poder buscarlas en lo que sale. */
function celular() {
  const llave = (k = Keypair.random()) => ({ k, publicKey: new Uint8Array(k.rawPublicKey()), sign: async (m) => new Uint8Array(k.sign(Buffer.from(m))) });
  const [propia, lee] = [llave(), llave()];
  return { account: accountOf(propia.publicKey), sign: propia.sign, reader: lee, saved: true, semillas: [propia.k, lee.k].map((k) => k.rawSecretKey()) };
}
/** Un celular en la página, hablando con la ruta de verdad. `salio` guarda todo lo que mandó. */
async function abrir(keys = celular(), { ip } = {}) {
  const { deal } = await (await ruta.GET()).json();
  const salio = [];
  const vistas = [];
  const fetchImpl = async (url, init) => {
    salio.push(init.body);
    return ruta.POST(await pedido(`http://localhost${url}`, { body: JSON.parse(init.body), ip }));
  };
  const game = createGame({ deal, keys, fetchImpl, wait: async () => undefined, onChange: (view) => vistas.push(view) });
  return { game, keys, deal, salio, vistas };
}
const jugado = async (deQuien) => {
  const j = await abrir(deQuien);
  await j.game.deposit();
  return j;
};
const falla = async (promesa, error) => assert.rejects(promesa, (e) => e instanceof SponsorFailed && (assert.equal(e.error, error), true));
const UNO = 1;

test("un juego entero: pone 5, lee a dos, nadie suma a quien no leyó, y vuelven 3", async () => {
  const { game, keys, vistas } = await abrir();
  assert.equal(await game.resume(), false, "nunca jugó");
  await game.deposit();
  assert.deepEqual(vistas.map((v) => v.doing).filter((d, i, all) => d !== all[i - 1]), ["account", "station", "deposit", null]);
  const { state } = game.view;
  assert.deepEqual([state.phase, state.deposit, state.paid, state.station, state.account], ["open", 5 * UNO, 0, 1, keys.account]);
  assert.deepEqual(Object.keys(state.txs), ["account", "money", "station", "phone", "deposit"]);
  assert.equal(usdcDe(keys.account), 0);

  const [una, otra] = [await game.next(), null];
  await game.read(una);
  await game.read((await game.next()) ?? otra);
  // El pago sale después de contar, y llega a la pantalla sin pedir nada.
  await esperar(() => game.view.state.paid === 2);
  assert.deepEqual([game.view.state.people.map((p) => p.status), game.view.state.paid], [["counted", "counted"], 2]);

  await game.cheat();
  assert.equal(game.view.state.cheat.code, 102, "la red dice que nadie autorizó ese celular");
  assert.equal(red.puertas.values().next().value.puestos[1].count, 2);

  await game.finish();
  const { event } = await practiceEvent();
  const fin = game.view.state;
  assert.deepEqual([fin.phase, fin.paid, fin.returned, usdcDe(keys.account), usdcDe(event.organizerAccount)], ["closed", 2, 3, 3, 2]);
  const pozo = await readPool(...fin.path.split("/").slice(2));
  assert.deepEqual([pozo.closed, pozo.people, pozo.released, pozo.refund, pozo.countedBy], [true, 2, 2, 3, "sponsor"]);
  const id = fin.path.split("/").pop();
  assert.deepEqual(await practiceCrowd(pozo.gate, id), fin.people.map(({ name }) => name), "su página muestra a la gente que se leyó, y no a quien no vino");
  assert.deepEqual([await practiceCrowd(pozo.gate, "999"), await practiceCrowd(contratoNuevo(), id)], [[], null], "y dice que es inventada");
});

test("cada vez que se le pagó a quien organiza tiene su enlace, con lo que fue", async () => {
  const { game } = await jugado();
  for (const van of [1, 2]) {
    await game.read(await game.next());
    await esperar(() => game.view.state.paid === van);
  }
  const { payments } = game.view.state;
  assert.deepEqual([payments.map(({ amount }) => amount), new Set(payments.map(({ txHash }) => txHash)).size], [[1, 1], 2]);
  // Dos leídas a la vez se pagan juntas, o de a una: siempre suman lo que cobró.
  await Promise.all([game.read(await game.next()), game.next().then(game.read)]);
  await esperar(() => game.view.state.paid === 4);
  assert.equal(game.view.state.payments.reduce((sum, { amount }) => sum + amount, 0), 4);
});

test("ninguna llave sale del celular, y sin su firma el servidor no puede dar ningún paso", async () => {
  const { game, keys, salio } = await jugado();
  await game.read(await game.next());
  for (const semilla of keys.semillas) {
    for (const como of [semilla.toString("hex"), semilla.toString("base64"), semilla.toString("base64url"), Keypair.fromRawEd25519Seed(semilla).secret()]) assert.ok(!salio.join("\n").includes(como));
  }
  const filas = JSON.stringify([await getDb().all("SELECT * FROM phone_sponsors"), await getDb().all("SELECT * FROM phone_sponsor_steps")]);
  assert.ok(!keys.semillas.some((s) => filas.includes(s.toString("base64url")) || filas.includes(s.toString("hex"))));
});

test("las llaves nacen en el navegador y son las mismas al volver; si no deja guardar, viven en la pestaña y se avisa", async () => {
  const { deal } = await abrir();
  assert.equal(await hasSponsorKeys(deal.gate), false);
  const [una, otra] = [await sponsorKeys(deal.gate), await sponsorKeys(deal.gate)];
  assert.deepEqual([una.saved, una.account === otra.account, await hasSponsorKeys(deal.gate)], [false, true, true]);
  assert.notDeepEqual(una.reader.publicKey, (await sponsorKeys("otra puerta")).reader.publicKey);
  assert.equal(una.account, Keypair.fromPublicKey(una.account).publicKey(), "es una cuenta de Stellar bien escrita");
  const { game } = await abrir(una);
  await game.deposit();
  assert.deepEqual([game.view.isUnsaved, game.view.state.phase], [true, "open"]);
});

test("con la cuenta preparada antes, el toque firma sin volver a preguntar", async () => {
  const { game, salio } = await abrir();
  await game.prepare();
  const antes = salio.length;
  assert.deepEqual([game.view.state.phase, cuantos("createAccount")], ["signing", 1]);
  await game.deposit();
  assert.deepEqual(salio.slice(antes).map((body) => JSON.parse(body).action), ["sign", "sign"]);
  assert.equal(game.view.state.phase, "open");
});

test("si se toca mientras la cuenta se está preparando, se espera lo que falta y no se pide dos veces", async () => {
  const { game, salio } = await abrir();
  await Promise.all([game.prepare(), game.deposit()]);
  assert.deepEqual([game.view.state.phase, salio.filter((body) => JSON.parse(body).action === "start").length, cuantos("createAccount")], ["open", 1, 1]);
});

test("quien llega se ve adentro desde el toque, y se lee con lo que muestra su celular en ese momento", async () => {
  const { game, vistas } = await jugado();
  const quien = await game.next();
  vistas.length = 0;
  const leida = game.read(quien);
  const [primera] = vistas;
  assert.deepEqual(primera.state.people, [{ person: quien.person, name: quien.name, status: "waiting", txHash: null }], "antes de que conteste nadie");
  assert.ok(!primera.state.arriving.some(({ person }) => person === quien.person));
  await leida;
  assert.equal(game.view.state.people[0].status, "counted");

  // Se quedó mirando a la que sigue: el código que tenía ya venció, y los que bajó también.
  const otra = await game.next();
  mock.timers.enable({ apis: ["Date"], now: Date.now() + 5 * 60_000 });
  try {
    assert.notEqual((await game.next()).code, otra.code);
    await game.read(otra);
  } finally {
    mock.timers.reset();
  }
  assert.deepEqual(game.view.state.people.map(({ person, status }) => [person, status]), [[quien.person, "counted"], [otra.person, "counted"]]);
});

test("si la red no contesta al leer, se insiste con la misma lectura y cuenta una vez; recargar también la sigue", async () => {
  const { game, deal, keys } = await jugado();
  const { gate } = globalThis.__rumboPresenceChain;
  const { recordMany } = gate;
  const quien = await game.next();
  gate.recordMany = async () => { throw new Error("fetch failed"); };
  await callado(() => falla(game.read(quien), "network"));
  assert.equal(game.view.state.people[0].status, "waiting", "llegó, y falta la red");
  gate.recordMany = recordMany;
  await game.read(quien);
  assert.deepEqual([game.view.state.people.map((p) => p.status), red.puertas.get(deal.gate).puestos[1].count], [["counted"], 1]);

  // La que quedó sin respuesta cuando se cerró la página: al volver se sigue mirando hasta que cuenta y se paga.
  const otra = await game.next();
  gate.recordMany = async () => { throw new Error("fetch failed"); };
  await callado(() => falla(game.read(otra), "network"));
  gate.recordMany = recordMany;
  await getDb().run("UPDATE phone_sponsor_visits SET created_at = ? WHERE status = 'waiting'", [new Date(Date.now() - 80_000).toISOString()]);
  const vuelve = await abrir(keys);
  assert.equal(await vuelve.game.resume(), true);
  await esperar(() => vuelve.game.view.state.paid === 2);
  assert.deepEqual([vuelve.game.view.state.people.map((p) => p.status), vuelve.game.view.state.paid], [["counted", "counted"], 2]);
});

test("se corte donde se corte, se sigue desde ahí: un solo depósito, y el puesto es el mismo", async () => {
  for (const paso of ["money", "station", "setKey", "deposit"]) {
    for (const como of ["antes", "despues"]) {
      red.pedidos.length = 0;
      const pozos = red.pozos.length;
      if (como === "antes") red.falla[paso] = new Error("fetch failed");
      else red.corta.add(paso);
      const { game, keys } = await abrir();
      await callado(() => game.deposit());
      const { state } = game.view;
      assert.deepEqual([state.phase, red.pozos.length - pozos, usdcDe(keys.account)], ["open", 1, 0], `${paso}, ${como}`);
      assert.equal(red.pozos.at(-1).station, state.station);
      assert.equal(cuantos("money") - (paso === "money" && como === "antes" ? 1 : 0), 1, `${paso}, ${como}: el USDC se da una vez`);
    }
  }
});

test("si se cierra la página en el medio, al volver sigue en el mismo paso", async () => {
  const keys = celular();
  // Se cierra después de cada respuesta: cada vuelta es una página nueva que hace un solo pedido y se va.
  const { deal } = await (await ruta.GET()).json();
  const proof = Buffer.from(await keys.sign(ownershipMessage(deal.gate))).toString("base64url");
  const pedir = async (body) => (await ruta.POST(await pedido("http://localhost/api/auspiciar", { body: { account: keys.account, proof, reader: Buffer.from(keys.reader.publicKey).toString("base64url"), ...body } }))).json();
  const primero = await pedir({ action: "start" });
  assert.deepEqual([primero.sign.map((r) => r.step), (await pedir({ action: "start" })).sign], [["money", "station"], primero.sign], "vuelve a pedir lo mismo, con el mismo número");
  const { game } = await abrir(keys);
  assert.equal(await game.resume(), true);
  assert.equal(game.view.state.phase, "signing");
  await game.deposit();
  const otra = await abrir(keys);
  assert.equal(await otra.game.resume(), true);
  assert.deepEqual([otra.game.view.state.phase, otra.game.view.state.path], ["open", game.view.state.path]);
  await otra.game.read(await otra.game.next());
  await game.finish();
  assert.equal(await otra.game.resume(), true);
  assert.deepEqual([otra.game.view.state.phase, otra.game.view.state.returned], ["closed", 4]);
  // Jugar otra vez es otro puesto y otro pozo, con la misma cuenta: el USDC que le quedó sigue siendo suyo.
  await otra.game.deposit();
  assert.deepEqual([otra.game.view.state.phase, otra.game.view.state.station, cuantos("createAccount"), usdcDe(keys.account)], ["open", 2, 1, 4]);
});

test("dos pestañas a la vez ponen la plata una sola vez", async () => {
  const keys = celular();
  const [una, otra] = [await abrir(keys), await abrir(keys)];
  await callado(() => Promise.all([una.game.deposit(), otra.game.deposit()]));
  assert.deepEqual([red.pozos.length, cuantos("money"), cuantos("station"), cuantos("deposit")], [1, 1, 1, 1]);
  assert.deepEqual([una.game.view.state.phase, otra.game.view.state.phase], ["open", "open"]);
  await Promise.all([una.game.finish(), otra.game.finish()]);
  assert.deepEqual([cuantos("cancel"), usdcDe(keys.account)], [1, 5]);
});

test("mucha gente juega a la vez en el mismo evento, cada quien con su puesto y su pozo", async () => {
  const mesas = await Promise.all(Array.from({ length: 12 }, () => jugado()));
  assert.equal(new Set(mesas.map((m) => m.game.view.state.station)).size, 12);
  assert.equal(new Set(mesas.map((m) => m.game.view.state.path)).size, 12);
  // A la misma persona inventada la leen todos, y a cada quien le cuenta en lo suyo.
  await Promise.all(mesas.map(async ({ game }) => game.read(await game.next())));
  await Promise.all(mesas.map(({ game }) => game.finish()));
  assert.ok(mesas.every(({ game, keys }) => game.view.state.returned === 4 && usdcDe(keys.account) === 4));
});

test("lo que se firmó y venció no entra: se pide de nuevo y se deposita una vez", async () => {
  const { game, keys } = await abrir();
  const { phone } = globalThis.__rumboPresenceChain;
  const { setKey, deposit } = phone;
  // La red avanza mucho entre que firmó y que se mandó, una sola vez.
  phone.deposit = async (...args) => {
    phone.deposit = deposit;
    red.ledger += 200;
    return deposit(...args);
  };
  await callado(() => game.deposit());
  Object.assign(phone, { setKey, deposit });
  assert.deepEqual([game.view.state.phase, red.pozos.length, cuantos("deposit"), usdcDe(keys.account)], ["open", 1, 2, 0]);
});

test("la firma de otra cuenta, o de otra cosa, no se manda", async () => {
  const { deal, keys } = await abrir();
  const intrusa = celular();
  const proof = async (k) => Buffer.from(await k.sign(ownershipMessage(deal.gate))).toString("base64url");
  const pedir = async (body) => {
    const res = await ruta.POST(await pedido("http://localhost/api/auspiciar", { body: { account: keys.account, proof: await proof(keys), reader: Buffer.from(keys.reader.publicKey).toString("base64url"), ...body } }));
    return { status: res.status, ...(await res.json()) };
  };
  assert.deepEqual((({ status, error, state }) => [status, error, state])(await pedir({ action: "start", proof: await proof(intrusa) })), [403, "signature", null]);
  assert.deepEqual((({ status, error }) => [status, error])(await pedir({ action: "start", reader: "corta" })), [400, "bad_request"]);
  await pedir({ action: "start" });
  const firmaDe = async (k, bytes) => Buffer.from(await k.sign(bytes)).toString("base64url");
  for (const signature of [await firmaDe(intrusa, randomBytes(32)), await firmaDe(keys, randomBytes(32)), "", "x".repeat(86), null]) {
    const { status, error, state } = await pedir({ action: "sign", signed: [{ step: "station", signature }] });
    assert.deepEqual([status, error, state.phase], [403, "signature", "signing"]);
  }
  for (const signed of [null, "x", [1, 2, 3], [null], ["x"]]) assert.equal((await pedir({ action: "sign", signed })).error, "bad_request");
  assert.deepEqual([cuantos("station"), cuantos("money")], [0, 0]);
  assert.equal((await pedir({ action: "borrar" })).error, "bad_request");
});

test("sin la firma del celular que autorizó quien juega, una lectura no cuenta", async () => {
  const { game, deal, keys } = await jugado();
  const quien = await game.next();
  const { gate } = JSON.parse(JSON.stringify(await (await ruta.POST(await pedido("http://localhost/api/auspiciar", { body: { account: keys.account, proof: Buffer.from(await keys.sign(ownershipMessage(deal.gate))).toString("base64url"), reader: Buffer.from(keys.reader.publicKey).toString("base64url"), action: "look" } }))).json()));
  const { signed } = await verifyQrSignature(quien.code, Buffer.from(gate.eventKey, "base64url"), { contract: deal.gate, networkPassphrase: deal.network, passes: gate.passes });
  const scannedAt = new Date().toISOString();
  const scope = { networkPassphrase: deal.network, gate: deal.gate };
  const leer = async (read) => (await (await ruta.POST(await pedido("http://localhost/api/auspiciar", { body: { account: keys.account, proof: Buffer.from(await keys.sign(ownershipMessage(deal.gate))).toString("base64url"), reader: Buffer.from(keys.reader.publicKey).toString("base64url"), action: "read", reads: [read] } }))).json()).error;
  const deOtro = await proveReading(scope, signed, scannedAt, celular().reader);
  assert.equal(await leer({ code: quien.code, scannedAt, proof: deOtro }), "not_read");
  const buena = await proveReading(scope, signed, scannedAt, keys.reader);
  assert.equal(await leer({ code: quien.code, scannedAt: new Date(Date.now() - 60_000).toISOString(), proof: buena }), "not_read", "con otra hora la firma no es de eso");
  assert.equal(await leer({ code: quien.code, scannedAt }), "not_read");
  assert.equal(await leer({ code: "AAAAAAAA.x", scannedAt, proof: buena }), "not_read");
  assert.equal(cuantos("recordMany"), 0);
  // Con la suya, sí. Y leerla dos veces cuenta una.
  await Promise.all([game.read(quien), game.read(quien)]);
  await game.read(quien);
  assert.deepEqual([game.view.state.people.length, red.puertas.get(deal.gate).puestos[1].count], [1, 1]);
});

test("si el nodo todavía no vio la autorización del celular, se le pregunta de nuevo", async () => {
  const { game } = await jugado();
  red.atrasado = 2;
  await game.read(await game.next());
  assert.equal(game.view.state.people[0].status, "counted");
});

test("si terminar se corta, al insistir no devuelve dos veces y dice lo que volvió", async () => {
  for (const conRegistro of [true, false]) {
    const { game, keys } = await jugado();
    await game.read(await game.next());
    red.corta.add("cancel");
    // Sin registro: la red ya se olvidó de esa transacción, y lo que volvió se lee del pozo.
    if (!conRegistro) globalThis.__rumboPresenceChain.phone.outcome = async () => ({ status: "missing" });
    await callado(() => game.finish());
    assert.deepEqual([game.view.state.phase, game.view.state.returned, usdcDe(keys.account)], ["closed", 4, 4]);
  }
});

test("los topes: por conexión y por día, sin frenar a quien ya estaba jugando", async () => {
  process.env.VERCEL = "1";
  try {
    const dentro = await abrir(celular(), { ip: "200.1.1.1" });
    await dentro.game.deposit();
    for (let i = 0; i < 59; i++) await (await abrir(celular(), { ip: "200.1.1.1" })).game.prepare();
    await falla((await abrir(celular(), { ip: "200.1.1.1" })).game.deposit(), "too_many");
    await (await abrir(celular(), { ip: "200.2.2.2" })).game.prepare();
    await dentro.game.read(await dentro.game.next());

    const hoy = Number((await getDb().one("SELECT COUNT(*) AS n FROM phone_sponsors")).n);
    process.env.RUMBO_SPONSOR_GAMES_PER_DAY = String(hoy + 1);
    await (await abrir(celular(), { ip: "200.3.3.3" })).game.prepare();
    const { game } = await abrir(celular(), { ip: "200.4.4.4" });
    await game.prepare();
    await falla(game.deposit(), "full_today");
    await dentro.game.finish();
    assert.equal(dentro.game.view.state.phase, "closed");
  } finally {
    delete process.env.VERCEL;
  }
});

test("armar la práctica dos veces no crea nada de nuevo, y sin ella el juego no se ofrece", async () => {
  const antes = await practiceEvent();
  red.pedidos.length = 0;
  await ensurePractice();
  assert.deepEqual([(await practiceEvent()).event.id, cuantos("createGate"), cuantos("poolContract"), cuantos("stockUp")], [antes.event.id, 0, 0, 0]);
  assert.equal(antes.event.published, false, "no es un evento al que se pueda ir");
  // A dos semanas del final se arma otro, y los juegos nuevos van a ese.
  await getDb().run("UPDATE event_gates SET closes_at = ? WHERE event_id = ?", [new Date(Date.now() + 5 * 86_400_000).toISOString(), antes.event.id]);
  await ensurePractice();
  const despues = await practiceEvent();
  assert.notEqual(despues.event.id, antes.event.id);
  // Si la red de prueba se reinicia, el que hay ya no está ahí: se pide otro a propósito.
  await getDb().run("UPDATE event_gates SET closes_at = ? WHERE event_id = ?", [new Date(Date.now() + 90 * 86_400_000).toISOString(), despues.event.id]);
  await ensurePractice(undefined, { isFresh: true });
  assert.ok(![antes.event.id, despues.event.id].includes((await practiceEvent()).event.id));
  const { getMetrics } = await import("../src/server/metricas.ts");
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  assert.equal((await getMetrics(day(-1), day(1))).totals.events, 0, "ninguna práctica cuenta como evento");

  await getDb().run("UPDATE event_gates SET closes_at = ?", [new Date(Date.now() - 1000).toISOString()]);
  assert.deepEqual(await (await ruta.GET()).json(), { deal: null });
  const res = await ruta.POST(await pedido("http://localhost/api/auspiciar", { body: { action: "look", account: "G", proof: "x", reader: "y" } }));
  assert.deepEqual([res.status, (await res.json()).error], [404, "closed"]);
  await ensurePractice();
});

test("mientras no corra la migración 044, no hay juego y lo demás sigue igual", { skip: MOTOR === "sqlite" && "en SQLite las migraciones corren al abrir" }, async () => {
  const { getEventPool } = await import("../src/server/presencia/tablas.ts");
  await getDb().exec("DROP TABLE phone_sponsor_visits, phone_sponsor_steps, phone_sponsors; ALTER TABLE event_gates DROP COLUMN practice; ALTER TABLE event_pools ALTER COLUMN sponsor_secret SET NOT NULL; DELETE FROM schema_migrations WHERE name = '044-auspicio-celular.sql'");
  const T = await import(`../src/server/presencia/celular/tablas.ts?otra`);
  assert.equal(await T.phoneTablesReady(), false);
  assert.equal(await T.openGame("x", "y"), null);
  assert.equal(await getEventPool("x"), null);
  await getDb().exec(readFileSync(join(APP_DIR, "src", "server", "migrations-pg", "044-auspicio-celular.sql"), "utf8"));
  assert.equal(await T.phoneTablesReady(), true, "se entera sola, sin reiniciar");
});
