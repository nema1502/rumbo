// El USDC de prueba se compra con XLM en la propia red: quién lo paga, cuánto, y qué pasa cuando no se puede (nadie lo
// vende, el precio disparado, la red que no contesta, dos cuentas a la vez). Sin red: friendbot, el RPC y Horizon son
// de mentira, con saldos de verdad: cada transacción que entra los mueve, y si algo no alcanza se cae entera.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Account, Horizon, Keypair, rpc } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const SPONSOR = Keypair.random();
process.env.STELLAR_SPONSOR_SECRET = SPONSOR.secret();
process.env.RUMBO_DEPLOY_JSON = "/dirección-de-mentira/despliegue.json";
process.env.STELLAR_FRIENDBOT_URL = "http://friendbot-de-mentira.invalido";
process.env.STELLAR_HORIZON_URL = "https://horizon-de-mentira.invalido";
process.env.STELLAR_FRIENDBOT_TIMEOUT_MS = "150";
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
delete process.env.RUMBO_INITIAL_TEST_USDC;

const stellar = await import("../src/server/stellar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { DevAccountProvider } = await import("../src/server/accounts.ts");
const { registrationAttempts } = await import("../src/server/limites.ts");
const { POST: inscribir } = await import("../src/app/api/evento/[slug]/inscripcion/route.ts");

const { CIRCLE_TEST_USDC } = stellar;
const repo = getRepo();
const provider = new DevAccountProvider(repo);

// ---------- La red de mentira ----------

/** Las cuentas: { xlm, usdc } con usdc null si no aceptan el USDC. */
const cuentas = new Map();
const red = {};
const PRECIO = 0.6;
function redNueva() {
  cuentas.clear();
  cuentas.set(SPONSOR.publicKey(), { xlm: 10_000, usdc: null });
  Object.assign(red, { precio: PRECIO, cotizaciones: 0, friendbot: "anda", recargas: [], mandadas: [], alEntrar: null });
}
redNueva();

const sinCuenta = (address) => Object.assign(new Error(`${address} no existe (de mentira)`), { response: { status: 404 } });
rpc.Server.prototype.getAccount = async (address) => {
  if (!cuentas.has(address)) throw sinCuenta(address);
  return new Account(address, "100");
};
Horizon.Server.prototype.loadAccount = async (address) => {
  const c = cuentas.get(address);
  if (!c) throw sinCuenta(address);
  const linea = c.usdc === null ? [] : [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: CIRCLE_TEST_USDC.issuer, balance: c.usdc.toFixed(7) }];
  return { subentry_count: linea.length, num_sponsoring: 0, num_sponsored: 0, balances: [...linea, { asset_type: "native", balance: c.xlm.toFixed(7), selling_liabilities: "0.0000000" }] };
};
/** Horizon deja de esperar a los treinta segundos, sin saber si la transacción va a entrar. */
const seCanso = () => Object.assign(new Error("timeout"), { response: { status: 504, data: { detail: "Your transaction submission request has timed out" } } });
// Cuando Horizon se cansa se le pregunta al nodo, que la conoce: acá todo lo que se manda entra.
rpc.Server.prototype.pollTransaction = async () => ({ status: rpc.Api.GetTransactionStatus.SUCCESS, ledger: 1 });
const rechazo = (...operations) => Object.assign(new Error("Request failed with status code 400"), { response: { status: 400, data: { extras: { result_codes: { transaction: "tx_failed", operations } } } } });
Horizon.Server.prototype.submitTransaction = async (tx) => {
  const alEntrar = red.alEntrar;
  red.alEntrar = null;
  await alEntrar?.(tx);
  // Todo o nada: se prueba sobre una copia.
  const despues = new Map([...cuentas].map(([k, v]) => [k, { ...v }]));
  for (const op of tx.operations) {
    const quien = op.source ?? SPONSOR.publicKey();
    if (op.type === "createAccount") {
      if (despues.has(op.destination)) throw rechazo("op_already_exists");
      despues.set(op.destination, { xlm: Number(op.startingBalance), usdc: null });
      despues.get(quien).xlm -= Number(op.startingBalance);
    } else if (op.type === "changeTrust") {
      despues.get(quien).usdc ??= 0;
    } else if (op.type === "pathPaymentStrictReceive") {
      if (red.precio === null) throw rechazo("op_too_few_offers");
      const cuesta = Number(op.destAmount) * red.precio;
      if (cuesta > Number(op.sendMax)) throw rechazo("op_over_source_max");
      if (despues.get(quien).xlm < cuesta) throw rechazo("op_underfunded");
      if (despues.get(op.destination)?.usdc == null) throw rechazo("op_no_trust");
      despues.get(quien).xlm -= cuesta;
      despues.get(op.destination).usdc += Number(op.destAmount);
    } else if (op.type === "payment") {
      despues.get(op.destination).usdc += Number(op.amount);
    } else throw new Error(`operación inesperada: ${op.type}`);
  }
  for (const [k, v] of despues) cuentas.set(k, v);
  red.mandadas.push(tx);
  return { hash: `h${red.mandadas.length}`, successful: true, ledger: 7 };
};
globalThis.fetch = async (url) => {
  const u = new URL(url);
  if (u.pathname === "/paths/strict-receive") {
    red.cotizaciones++;
    if (red.precio === "caida") throw new TypeError("fetch failed (de mentira)");
    const records = red.precio === null ? [] : [{ source_asset_type: "native", source_amount: (Number(u.searchParams.get("destination_amount")) * red.precio).toFixed(7), path: [] }];
    return { ok: true, status: 200, json: async () => ({ _embedded: { records } }) };
  }
  if (u.hostname.startsWith("friendbot")) {
    if (red.friendbot !== "anda") throw new TypeError("friendbot caído (de mentira)");
    const addr = u.searchParams.get("addr");
    const c = cuentas.get(addr);
    // Como el de verdad: 10.000 para una cuenta nueva, y también para una que tiene menos que eso.
    if (c && c.xlm >= 10_000) return { ok: false, status: 400, text: async () => "account already funded to starting balance" };
    if (c) red.recargas.push(addr);
    cuentas.set(addr, { xlm: (c?.xlm ?? 0) + 10_000, usdc: c?.usdc ?? null });
    return { ok: true, status: 200, text: async () => "" };
  }
  assert.fail(`pedido inesperado: ${url}`);
};

let n = 0;
const crearPersona = () => repo.upsertPerson({ name: `Persona ${++n}`, email: `usdc-${n}-${Date.now().toString(36)}@example.com` });
const tipos = (tx) => tx.operations.map((o) => o.type);
const compras = () => red.mandadas.flatMap((tx) => tx.operations).filter((o) => o.type === "pathPaymentStrictReceive");
const cerca = (a, b, texto) => assert.ok(Math.abs(a - b) < 1e-6, `${texto ?? ""} ${a} en vez de ${b}`);
/** Una cuenta que ya existe y acepta el USDC, sin saldo. */
function cuentaPropia(xlm = 2) {
  const llave = Keypair.random();
  cuentas.set(llave.publicKey(), { xlm, usdc: 0 });
  return llave;
}

/** El reloj: la patrocinadora se revisa una vez por minuto como mucho, y cada prueba empieza en otro minuto. */
const ahora = Date.now;
let adelanto = 0;
Date.now = () => ahora() + adelanto;
beforeEach(async () => {
  adelanto += 120_000;
  redNueva();
  await registrationAttempts().clear();
});

// ---------- Cuánto cuesta ----------

test("sin configurar nada, el USDC es el de Circle", () => {
  const { code, issuer, contract } = stellar.getTestAsset();
  assert.deepEqual({ code, issuer, contract }, { ...CIRCLE_TEST_USDC });
  assert.equal(stellar.getTestAsset().asset.contractId(stellar.NETWORK_PASSPHRASE), CIRCLE_TEST_USDC.contract, "el contrato escrito es el de ese activo");
  assert.equal(stellar.ownUsdcIssuer(), null);
});

test("la cotización da el precio y un tope con margen; sin camino, con el precio disparado o sin red, dice cuál de las tres", async () => {
  const q = await stellar.quoteUsdc(10);
  assert.deepEqual([q.xlm, q.sendMax, q.path], [6, "6.3000000", []]);
  const falla = async (precio, reason) => {
    red.precio = precio;
    await assert.rejects(stellar.quoteUsdc(10), (e) => e instanceof stellar.UsdcUnavailable && e.reason === reason);
  };
  await falla(null, "no_path");
  await falla(stellar.MAX_XLM_PER_USDC + 1, "price");
  const antes = red.cotizaciones;
  await falla("caida", "network");
  assert.equal(red.cotizaciones - antes, 2, "si la red no contesta se pide una vez más, y no más que eso");
});

// ---------- Una cuenta nueva ----------

test("una cuenta nueva compra su saldo con el XLM de friendbot, y con eso ya alcanza para la entrada", async () => {
  const persona = await crearPersona();
  const cuenta = await provider.getOrCreateForPerson(persona.id, 10);
  assert.equal(red.mandadas.length, 1, "todo en una transacción");
  assert.deepEqual(tipos(red.mandadas[0]), ["changeTrust", "pathPaymentStrictReceive"]);
  cerca(cuentas.get(cuenta).usdc, 20);
  cerca(cuentas.get(cuenta).xlm, 10_000 - 12);
  cerca(cuentas.get(SPONSOR.publicKey()).xlm, 10_000, "la patrocinadora no puso nada:");
});

test("quien se inscribió gratis y después compra acepta el USDC y lo consigue en ese momento, en una transacción", async () => {
  const persona = await crearPersona();
  const cuenta = await provider.getOrCreateForPerson(persona.id);
  assert.deepEqual([red.mandadas.length, red.cotizaciones, cuentas.get(cuenta).usdc], [0, 0, null], "gratis: ni una transacción de más, ni se pregunta el precio");
  assert.equal(await provider.getOrCreateForPerson(persona.id, 10), cuenta);
  assert.deepEqual(red.mandadas.map(tipos), [["changeTrust", "pathPaymentStrictReceive"]]);
  cerca(cuentas.get(cuenta).usdc, 20);
});

test("una entrada más cara que el saldo inicial: compra lo que cuesta la entrada", async () => {
  const cuenta = await provider.getOrCreateForPerson((await crearPersona()).id, 150);
  cerca(cuentas.get(cuenta).usdc, 150);
});

for (const [precio, que] of [[null, "nadie vende USDC"], [500, "el precio está disparado"], ["caida", "Horizon no da el precio"]]) {
  test(`si ${que}, la inscripción gratis sale igual, y la paga dice por qué no`, async () => {
    red.precio = precio;
    const gratis = await crearPersona();
    const cuenta = await provider.getOrCreateForPerson(gratis.id);
    assert.equal((await repo.getDevAccount(gratis.id)).funded, true);
    assert.equal(red.mandadas.length, 0, "la cuenta queda lista sin mandar nada: el USDC no hace falta");
    assert.equal(cuentas.get(cuenta).usdc, null);

    const paga = await crearPersona();
    await assert.rejects(provider.getOrCreateForPerson(paga.id, 10), stellar.UsdcUnavailable);
    // Cuando el mercado vuelve, la misma persona compra sin empezar de cero.
    red.precio = PRECIO;
    cerca(cuentas.get(await provider.getOrCreateForPerson(paga.id, 10)).usdc, 20);
  });
}

test("si el precio salta entre cotizar y comprar, la cuenta queda lista y la entrada se compra con el precio nuevo", async () => {
  red.alEntrar = () => {
    red.precio = PRECIO * 2;
  };
  const cuenta = await provider.getOrCreateForPerson((await crearPersona()).id, 10);
  assert.deepEqual(red.mandadas.map(tipos), [["changeTrust"], ["pathPaymentStrictReceive"]]);
  assert.equal(compras()[0].source, cuenta, "la sigue pagando la cuenta");
  cerca(cuentas.get(cuenta).usdc, 20);
});

test("dos cuentas nuevas a la vez compran cada una lo suyo", async () => {
  const personas = await Promise.all([crearPersona(), crearPersona()]);
  const [a, b] = await Promise.all(personas.map((p) => provider.getOrCreateForPerson(p.id, 10)));
  assert.notEqual(a, b);
  for (const cuenta of [a, b]) cerca(cuentas.get(cuenta).usdc, 20);
  assert.deepEqual(compras().map((o) => o.source).sort(), [a, b].sort());
});

test("sin friendbot, la patrocinadora crea la cuenta y, solo si la entrada es paga, le compra lo justo", async () => {
  red.friendbot = "caído";
  const gratis = await provider.getOrCreateForPerson((await crearPersona()).id);
  assert.equal(compras().length, 0, "por una inscripción gratis no gasta en USDC");
  cerca(cuentas.get(gratis).usdc, 0);

  const paga = await provider.getOrCreateForPerson((await crearPersona()).id, 10);
  const [compra] = compras();
  assert.deepEqual([compra.source, compra.destination, Number(compra.destAmount)], [SPONSOR.publicKey(), paga, 10]);
  cerca(cuentas.get(paga).usdc, 10);
  cerca(cuentas.get(SPONSOR.publicKey()).xlm, 10_000 - 2 - 2 - 6);
});

// ---------- Lo que falta para una entrada ----------

test("la cuenta propia de una persona: la patrocinadora le manda lo que le falta, y nada si ya le alcanza", async () => {
  const llave = cuentaPropia();
  cuentas.get(llave.publicKey()).usdc = 4;
  await stellar.walletChain.topUpTestUsdc(llave.publicKey(), 10);
  assert.deepEqual(red.mandadas.map(tipos), [["pathPaymentStrictReceive"]]);
  assert.equal(red.mandadas[0].signatures.length, 1, "firma solo la patrocinadora");
  cerca(cuentas.get(llave.publicKey()).usdc, 10);
  cerca(cuentas.get(llave.publicKey()).xlm, 2, "de su XLM no salió nada:");
  await stellar.walletChain.topUpTestUsdc(llave.publicKey(), 10);
  assert.equal(red.mandadas.length, 1);
});

test("una cuenta de antes, que solo aceptaba el USDC viejo, acepta el de Circle y lo compra en la misma transacción", async () => {
  const persona = await crearPersona();
  const llave = Keypair.random();
  await repo.saveDevAccount({ personId: persona.id, publicKey: llave.publicKey(), secretKey: llave.secret(), funded: true });
  cuentas.set(llave.publicKey(), { xlm: 9_999, usdc: null });
  await provider.getOrCreateForPerson(persona.id, 10);
  assert.deepEqual(red.mandadas.map(tipos), [["changeTrust", "pathPaymentStrictReceive"]]);
  cerca(cuentas.get(llave.publicKey()).usdc, 20);
});

test("si la respuesta se corta pero la compra entró, no se compra dos veces", async () => {
  const llave = cuentaPropia();
  const submit = Horizon.Server.prototype.submitTransaction;
  Horizon.Server.prototype.submitTransaction = async (tx) => {
    await submit(tx);
    throw seCanso();
  };
  try {
    await stellar.walletChain.topUpTestUsdc(llave.publicKey(), 10);
  } finally {
    Horizon.Server.prototype.submitTransaction = submit;
  }
  assert.equal(compras().length, 1);
  cerca(cuentas.get(llave.publicKey()).usdc, 10);
});

test("con la red llena, si Horizon se cansa de esperar y la transacción venció afuera, se manda otra", async () => {
  const llave = cuentaPropia();
  const { submitTransaction: submit } = Horizon.Server.prototype;
  const { pollTransaction: poll } = rpc.Server.prototype;
  let cansado = 0;
  Horizon.Server.prototype.submitTransaction = async (tx) => {
    if (cansado++ === 0) throw seCanso();
    return submit(tx);
  };
  // El nodo ya vio cerrar un ledger después del vencimiento, y no la conoce: no entró ni va a entrar.
  rpc.Server.prototype.pollTransaction = async () => ({ status: rpc.Api.GetTransactionStatus.NOT_FOUND, latestLedgerCloseTime: Date.now() / 1000 + 3600, oldestLedgerCloseTime: 1 });
  try {
    await stellar.walletChain.topUpTestUsdc(llave.publicKey(), 10);
  } finally {
    Horizon.Server.prototype.submitTransaction = submit;
    rpc.Server.prototype.pollTransaction = poll;
  }
  assert.equal(cansado, 2);
  assert.equal(compras().length, 1);
  cerca(cuentas.get(llave.publicKey()).usdc, 10);
});

// ---------- La patrocinadora ----------

test("con poco XLM, friendbot recarga a la patrocinadora; con bastante, ni se le pide", async () => {
  await stellar.keepSponsorFunded();
  assert.deepEqual(red.recargas, []);
  adelanto += 120_000;
  cuentas.get(SPONSOR.publicKey()).xlm = 300;
  await Promise.all([crearPersona(), crearPersona()].map(async (p) => provider.getOrCreateForPerson((await p).id)));
  assert.deepEqual(red.recargas, [SPONSOR.publicKey()], "una sola vez, aunque lleguen dos a la vez");
  cerca(cuentas.get(SPONSOR.publicKey()).xlm, 10_300);
});

test("sin friendbot, la patrocinadora guarda lo que hace falta para las comisiones: no lo gasta en USDC", async () => {
  red.friendbot = "caído";
  cuentas.get(SPONSOR.publicKey()).xlm = stellar.SPONSOR_FLOOR_XLM + 3;
  const llave = cuentaPropia();
  await assert.rejects(stellar.walletChain.topUpTestUsdc(llave.publicKey(), 10), (e) => e.reason === "no_funds");
  cerca(cuentas.get(SPONSOR.publicKey()).xlm, stellar.SPONSOR_FLOOR_XLM + 3);
  // Y una inscripción gratis sigue saliendo.
  await provider.getOrCreateForPerson((await crearPersona()).id);
});

test("la patrocinadora pone un tope por compra", async () => {
  red.precio = 15;
  const llave = cuentaPropia();
  await assert.rejects(stellar.walletChain.topUpTestUsdc(llave.publicKey(), 100), (e) => e.reason === "no_funds");
  assert.equal(red.mandadas.length, 0);
});

// ---------- El USDC propio de un clon ----------

test("con un USDC propio, el saldo lo manda su emisor, como siempre, y no se cotiza nada", async () => {
  const emisor = Keypair.random();
  Object.assign(process.env, { STELLAR_ISSUER_SECRET: emisor.secret(), STELLAR_ASSET_ISSUER: emisor.publicKey() });
  try {
    red.friendbot = "caído";
    await provider.getOrCreateForPerson((await crearPersona()).id);
    assert.deepEqual(tipos(red.mandadas[0]), ["createAccount", "changeTrust", "payment"]);
    assert.equal(red.mandadas[0].operations[2].source, emisor.publicKey());
    assert.equal(red.cotizaciones, 0);
  } finally {
    delete process.env.STELLAR_ISSUER_SECRET;
    delete process.env.STELLAR_ASSET_ISSUER;
  }
});

// ---------- Lo que ve quien compra ----------

const recibo = (number) => ({ hash: "a".repeat(64), ledger: 1, returnValue: number, number });
stellar.rumboPass.register = async () => recibo(1);
const vendidas = [];
stellar.rumboPass.buy = async (contractId) => {
  vendidas.push(contractId);
  return recibo(2);
};
const deOtroUsdc = new Set();
stellar.rumboPass.info = async (contractId) => ({ asset: deOtroUsdc.has(contractId) ? "COTROACTIVO" : CIRCLE_TEST_USDC.contract });
async function comprar(datos) {
  const res = await inscribir(
    await pedido(`http://localhost/api/evento/${datos.event.slug}/inscripcion`, { ip: "190.0.0.9", body: { ticketTypeId: datos.ticket.id, name: "Persona Prueba", email: `compra-${++n}@example.com`, lang: "es" } }),
    { params: Promise.resolve({ slug: datos.event.slug }) },
  );
  return { status: res.status, cuerpo: await res.json() };
}

test("la compra sale con el USDC comprado; si no se consigue, la API lo dice y no se cobra nada", async () => {
  const pago = await eventoDePrueba(repo, { precio: 10 });
  assert.equal((await comprar(pago)).status, 201);
  assert.equal(vendidas.length, 1);
  red.precio = null;
  assert.deepEqual(await comprar(pago), { status: 503, cuerpo: { error: "no_usdc" } });
  assert.equal(vendidas.length, 1);
  assert.equal((await comprar(await eventoDePrueba(repo))).status, 201, "la gratis sale igual");
});

test("un evento publicado con otro USDC: se dice antes de crear una cuenta o de comprar nada", async () => {
  const viejo = await eventoDePrueba(repo, { precio: 10 });
  await repo.updateTicketType(viejo.ticket.id, { contractId: "CVIEJO" });
  deOtroUsdc.add("CVIEJO");
  const antes = vendidas.length;
  assert.deepEqual(await comprar(viejo), { status: 409, cuerpo: { error: "other_asset" } });
  assert.deepEqual([red.mandadas.length, red.cotizaciones, vendidas.length], [0, 0, antes]);
  assert.equal(cuentas.size, 1, "no se creó ninguna cuenta");
});
