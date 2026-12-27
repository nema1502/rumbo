// El fondeo de una cuenta nueva de la red de prueba: friendbot primero, con un tiempo límite propio
// (STELLAR_FRIENDBOT_TIMEOUT_MS); si friendbot no contesta o falla, la cuenta que paga las comisiones crea
// la cuenta al principio de la misma transacción clásica que arma setUpOnChain. Con el XLM de friendbot, la cuenta
// compra su saldo inicial de USDC en esa transacción (lo demás de la compra está en comprar-usdc.test.mjs). Sin red:
// friendbot, el RPC y Horizon son de mentira (se parchean acá, junto con fetch).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Horizon, Keypair, rpc } from "@stellar/stellar-sdk";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();

// Llaves y direcciones de mentira: friendbot apunta a una dirección que no existe (como pide el issue).
const SPONSOR = Keypair.random();
process.env.STELLAR_SPONSOR_SECRET = SPONSOR.secret();
process.env.RUMBO_DEPLOY_JSON = "/dirección-de-mentira/despliegue.json";
process.env.STELLAR_FRIENDBOT_URL = "http://friendbot-de-mentira.invalido";
process.env.STELLAR_FRIENDBOT_TIMEOUT_MS = "150";

const stellar = await import("../src/server/stellar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { DevAccountProvider } = await import("../src/server/accounts.ts");

/** Una persona guardada: dev_accounts le pertenece (llave foránea). */
const crearPersona = (name) => getRepo().upsertPerson({ name, email: `${name.toLowerCase()}-${Date.now().toString(36)}@example.com` });

/** Las cuentas que la red de mentira ya conoce, más un modo "todas existen" para el caso de ya existía. */
const conocidas = new Set();
let todoExiste = false;
/** Las transacciones clásicas que Horizon de mentira recibió. */
const mandadas = [];
/** Los pedidos a friendbot { url, signal }. */
const pedidosFriendbot = [];

const getAccountOriginal = rpc.Server.prototype.getAccount;
rpc.Server.prototype.getAccount = async function (address) {
  if (todoExiste || address === SPONSOR.publicKey() || conocidas.has(address)) return new Account(address, "100");
  throw new Error(`${address} no existe en la red (de mentira)`);
};
/** Horizon: cualquier cuenta que se le pregunte tiene los 10.000 XLM de friendbot. */
Horizon.Server.prototype.loadAccount = async () => ({
  subentry_count: 0,
  num_sponsoring: 0,
  num_sponsored: 0,
  balances: [{ asset_type: "native", balance: "10000.0000000", selling_liabilities: "0.0000000" }],
});
/** Lo que pasa en la red justo antes de que entre la próxima transacción (una sola vez), o null. */
let antesDeEntrar = null;
Horizon.Server.prototype.submitTransaction = async function (tx) {
  const paso = antesDeEntrar;
  antesDeEntrar = null;
  paso?.(tx);
  // Como la red: crear una cuenta que ya existe tira abajo la transacción entera.
  const crea = tx.operations.find((o) => o.type === "createAccount");
  if (crea && conocidas.has(crea.destination)) {
    throw Object.assign(new Error("Request failed with status code 400"), {
      response: { status: 400, data: { extras: { result_codes: { transaction: "tx_failed", operations: ["op_already_exists"] } } } },
    });
  }
  if (crea) conocidas.add(crea.destination);
  mandadas.push(tx);
  return { hash: `h${mandadas.length}`, successful: true, ledger: 7 };
};

const fetchOriginal = globalThis.fetch;
/** Friendbot es el que se le pase; el precio del USDC contesta siempre 0,6 XLM. */
const usarFetch = (friendbot) => {
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes("/paths/strict-receive")) return friendbot(url, init);
    const amount = Number(new URL(url).searchParams.get("destination_amount"));
    return { ok: true, json: async () => ({ _embedded: { records: [{ source_asset_type: "native", source_amount: (amount * 0.6).toFixed(7), path: [] }] } }) };
  };
};
/** Un friendbot que no responde nunca, pero que corta cuando le dan tiempo límite. */
const fetchCallado = (url, init) =>
  new Promise((_resolve, reject) => {
    pedidosFriendbot.push({ url: String(url), signal: init?.signal });
    init.signal.addEventListener("abort", () => {
      const error = new TypeError("se cortó por el tiempo límite (de mentira)");
      error.name = "TimeoutError";
      reject(error);
    });
  });

test("si friendbot no contesta, la cuenta que paga las comisiones crea la cuenta al principio de la transacción y la cuenta queda lista", async () => {
  const repo = getRepo();
  const provider = new DevAccountProvider(repo);
  const person = await crearPersona("Con respaldo");
  const pedidosAntes = pedidosFriendbot.length;
  const mandadasAntes = mandadas.length;

  usarFetch(async (url) => {
    pedidosFriendbot.push({ url: String(url), signal: undefined });
    throw new TypeError("conexión cortada (de mentira)");
  });
  try {
    const cuenta = await provider.getOrCreateForPerson(person.id);
    const guardada = await repo.getDevAccount(person.id);
    assert.equal(guardada.funded, true, "la cuenta quedó marcada como fondeada");

    assert.equal(pedidosFriendbot.length - pedidosAntes, 1, "se le pidió a friendbot una vez");
    assert.match(pedidosFriendbot.at(-1).url, /addr=/);

    assert.equal(mandadas.length - mandadasAntes, 1, "una sola transacción clásica");
    const ops = mandadas.at(-1).operations;
    assert.deepEqual(ops.map((o) => o.type), ["createAccount", "changeTrust"], "createAccount va primero; con 2 XLM no tiene con qué comprar USDC, y la patrocinadora no lo paga por las dudas");
    assert.equal(ops[0].destination, cuenta);
    assert.equal(String(ops[0].source), SPONSOR.publicKey(), "la fuente es la cuenta que paga las comisiones");
    assert.equal(Number(ops[0].startingBalance), Number(stellar.NEW_ACCOUNT_XLM));
    assert.equal(ops[1].line.getIssuer(), stellar.CIRCLE_TEST_USDC.issuer, "la línea de confianza es al USDC de Circle, sin configurar nada");
    assert.equal(ops[1].source, cuenta);
    assert.equal(mandadas.at(-1).signatures.length, 2, "firman la patrocinadora y la cuenta");
  } finally {
    usarFetch(fetchOriginal);
  }
});

test("el pedido a friendbot se corta solo al vencer su tiempo límite, y con eso el respaldo entra igual", async () => {
  const repo = getRepo();
  const provider = new DevAccountProvider(repo);
  const person = await crearPersona("Con tiempo límite");

  const antes = mandadas.length;
  usarFetch(fetchCallado);
  try {
    const t0 = Date.now();
    const cuenta = await provider.getOrCreateForPerson(person.id);
    assert.ok(Date.now() - t0 < 10_000, `no se esperó de más (tardó ${Date.now() - t0} ms)`);
    assert.ok(pedidosFriendbot.at(-1).signal instanceof AbortSignal, "el pedido salió con señal de corte");
    const ops = mandadas.at(-1).operations;
    assert.equal(ops[0].type, "createAccount");
    assert.equal(ops[0].destination, cuenta);
    assert.equal(String(ops[0].source), SPONSOR.publicKey());
    assert.ok(mandadas.length > antes);
  } finally {
    usarFetch(fetchOriginal);
  }
});

test("si friendbot entra tarde, justo antes que el respaldo, se manda de nuevo sin crear la cuenta y la persona no ve un error", async () => {
  const repo = getRepo();
  const person = await crearPersona("Friendbot lento");
  const antes = mandadas.length;
  antesDeEntrar = (tx) => conocidas.add(tx.operations[0].destination);
  usarFetch(fetchCallado);
  try {
    await new DevAccountProvider(repo).getOrCreateForPerson(person.id);
    assert.equal((await repo.getDevAccount(person.id)).funded, true);
    assert.equal(mandadas.length - antes, 1, "la primera se cayó entera y entró una sola");
    assert.deepEqual(mandadas.at(-1).operations.map((o) => o.type), ["changeTrust"]);
  } finally {
    antesDeEntrar = null;
    usarFetch(fetchOriginal);
  }
});

test("dos pedidos a la vez de la misma persona con friendbot caído terminan bien, con la cuenta creada una sola vez", async () => {
  const repo = getRepo();
  const person = await crearPersona("Dos a la vez");
  const llave = Keypair.random();
  await repo.saveDevAccount({ personId: person.id, publicKey: llave.publicKey(), secretKey: llave.secret(), funded: false });
  const antes = mandadas.length;
  usarFetch(fetchCallado);
  try {
    const provider = new DevAccountProvider(repo);
    const cuentas = await Promise.all([provider.getOrCreateForPerson(person.id), provider.getOrCreateForPerson(person.id)]);
    assert.deepEqual(cuentas, [llave.publicKey(), llave.publicKey()]);
    const creadas = mandadas.slice(antes).filter((tx) => tx.operations[0].type === "createAccount");
    assert.equal(creadas.length, 1);
  } finally {
    usarFetch(fetchOriginal);
  }
});

test("si la red rechaza el respaldo por otra cosa, el error sigue siendo un error", async () => {
  const repo = getRepo();
  const person = await crearPersona("Red caída");
  const antes = mandadas.length;
  antesDeEntrar = () => {
    throw new Error("la red no contesta (de mentira)");
  };
  usarFetch(fetchCallado);
  try {
    await assert.rejects(new DevAccountProvider(repo).getOrCreateForPerson(person.id));
    assert.equal(mandadas.length, antes, "no se reintenta a ciegas");
    assert.equal((await repo.getDevAccount(person.id)).funded, false);
  } finally {
    antesDeEntrar = null;
    usarFetch(fetchOriginal);
  }
});

test("fundWithFriendbot corta el pedido y da un error del friendbot cuando se queda callado", async () => {
  usarFetch(fetchCallado);
  try {
    const t0 = Date.now();
    await assert.rejects(stellar.fundWithFriendbot(Keypair.random().publicKey()), (error) => {
      assert.match(error.message, /Friendbot/);
      return true;
    });
    assert.ok(Date.now() - t0 < 10_000, `cortó en ${Date.now() - t0} ms, no de más`);
  } finally {
    usarFetch(fetchOriginal);
  }
});

test("si friendbot contesta, nada cambia: la cuenta no se crea otra vez", async () => {
  const pedidosAntes = pedidosFriendbot.length;
  usarFetch(async (url) => {
    pedidosFriendbot.push({ url: String(url), signal: undefined });
    return { ok: true, text: async () => "" };
  });
  try {
    const fondeada = await stellar.fundWithFriendbot(Keypair.random().publicKey());
    assert.equal(fondeada, true, "fundWithFriendbot sigue contando lo que ella misma fondeó");

    const antes = mandadas.length;
    const repo = getRepo();
    const provider = new DevAccountProvider(repo);
    const person = await crearPersona("Friendbot contesta");
    await provider.getOrCreateForPerson((await crearPersona("Entrada gratis")).id);
    assert.equal(mandadas.length, antes, "para una entrada gratis alcanza con la cuenta de friendbot: ninguna transacción de más");
    const cuenta = await provider.getOrCreateForPerson(person.id, 10);
    const ops = mandadas.at(-1).operations;
    assert.deepEqual(ops.map((o) => o.type), ["changeTrust", "pathPaymentStrictReceive"], "sin createAccount de más");
    assert.equal(ops[0].source, cuenta);
    assert.deepEqual([ops[1].source, ops[1].destination], [cuenta, cuenta], "la cuenta compra para sí misma, con su XLM");
    assert.equal(ops[1].sendAsset.isNative(), true);
    assert.equal(ops[1].destAsset.getIssuer(), stellar.CIRCLE_TEST_USDC.issuer);
    assert.equal(Number(ops[1].destAmount), 20, "el saldo inicial: dos entradas de muestra");
    assert.equal(Number(ops[1].sendMax), 12.6, "lo cotizado más un 5 por ciento");
    assert.equal(mandadas.at(-1).signatures.length, 2, "firman la patrocinadora, que paga la comisión, y la cuenta");
    assert.ok(mandadas.length > antes);
    assert.equal(pedidosFriendbot.length - pedidosAntes, 3, "una para fundWithFriendbot sola y una por cada persona");
  } finally {
    usarFetch(fetchOriginal);
  }
});

test("si la cuenta ya existe en la red, no se le crea otra y sigue la línea de confianza igual", async () => {
  const pedidosAntes = pedidosFriendbot.length;
  todoExiste = true;
  try {
    const fondeada = await stellar.fundWithFriendbot(Keypair.random().publicKey());
    assert.equal(fondeada, false, "fundWithFriendbot sigue contando que ya estaba");
    assert.equal(pedidosFriendbot.length, pedidosAntes, "friendbot ni se consulta");

    const antes = mandadas.length;
    const repo = getRepo();
    const provider = new DevAccountProvider(repo);
    const person = await crearPersona("Ya existía");
    await provider.getOrCreateForPerson(person.id, 10);
    const ops = mandadas.at(-1).operations;
    assert.deepEqual(ops.map((o) => o.type), ["changeTrust", "pathPaymentStrictReceive"], "la cuenta ya existe: nada que crear");
    assert.ok(mandadas.length > antes);
  } finally {
    todoExiste = false;
    usarFetch(fetchOriginal);
  }
});
