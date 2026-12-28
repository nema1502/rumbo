// Las cuentas de repuesto (src/server/cuentas-listas.ts): quien se inscribe toma una ya creada, nunca la misma que otra
// persona, y si no hay o no sirve la crea friendbot como siempre. Se reponen solas, después de contestar. Sin red:
// friendbot, el nodo y Horizon son de mentira, con cuentas de verdad: existe solo la que alguien creó.
//
// Con Postgres local (PGlite) nunca hay dos transacciones abiertas a la par, así que acá se comprueba el resultado y no el
// SKIP LOCKED: eso se probó aparte contra un Postgres de varias conexiones.
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { Account, Horizon, Keypair, rpc, xdr } from "@stellar/stellar-sdk";
import { APP_DIR, MOTOR, capturarConsola, entornoDePrueba, mananaALas9 } from "./lib/entorno.mjs";

const datos = entornoDePrueba();
const SPONSOR = Keypair.random();
process.env.STELLAR_SPONSOR_SECRET = SPONSOR.secret();
process.env.STELLAR_FRIENDBOT_URL = "http://friendbot-de-mentira.invalido";

const stellar = await import("../src/server/stellar.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { DevAccountProvider } = await import("../src/server/accounts.ts");
const { channelKey } = await import("../src/server/canales.ts");
const { BUSY } = await import("../src/server/compartido.ts");
const { MAX_SPARES, countSpares, fillSpares, refillBelow, refillSpares, spareTarget, takeSpareAccount } = await import("../src/server/cuentas-listas.ts");
const { networkProvisioner, publishEvent } = await import("../src/server/kit/publicar.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { publicRegistration } = await import("../src/server/evento/inscripcion.ts");

const soloPg = MOTOR === "sqlite" ? { skip: "solo con el motor Postgres (pnpm test:pg)" } : {};
const repo = getRepo();
const provider = new DevAccountProvider(repo);

// Un pedido de Next, que es lo que after() necesita alrededor: lo que se deja para después de contestar queda en `despues`.
globalThis.AsyncLocalStorage = AsyncLocalStorage; // lo pone Next al levantar
const { workAsyncStorage } = createRequire(import.meta.url)("next/dist/server/app-render/work-async-storage.external");
const despues = [];
const enUnPedido = (fn) => workAsyncStorage.run({ afterContext: { after: (tarea) => void despues.push(tarea) } }, fn);
const yaContestado = () => Promise.all(despues.splice(0).map((tarea) => tarea()));
const cuentaPara = (quien, usdc) => enUnPedido(() => provider.getOrCreateForPerson(quien, usdc));

// ---------- La red de mentira ----------

/** Las cuentas que existen, con su XLM y su USDC (null: no lo aceptan). */
const cuentas = new Map();
const red = {};
const claveDe = (address) => xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrPublicKey() })).toXdr("base64");

rpc.Server.prototype.getAccount = async (address) => {
  if (red.caida) throw new Error("el nodo no contesta (de mentira)");
  if (!cuentas.has(address)) throw new Error(`Account not found: ${address}`);
  return new Account(address, "100");
};
rpc.Server.prototype.getLedgerEntries = async (...keys) => {
  if (red.caida) throw new Error("el nodo no contesta (de mentira)");
  red.consultas++;
  const porClave = new Map([...cuentas.keys()].map((address) => [claveDe(address), address]));
  const entries = keys.filter((key) => porClave.has(key.toXdr("base64"))).map((key) => ({ key, val: { type: "account", value: { balance: BigInt(cuentas.get(porClave.get(key.toXdr("base64"))).xlm) * 10_000_000n } } }));
  return { latestLedger: 50, entries };
};
/** Crear cuentas va por el nodo. Una de más de cien operaciones, o que cree una que ya existe, no entra. */
rpc.Server.prototype.sendTransaction = async (tx) => {
  if (red.rechaza) return { status: "ERROR", hash: "x" };
  assert.ok(tx.operations.length <= stellar.MAX_OPERATIONS);
  for (const op of tx.operations) {
    assert.equal(op.type, "createAccount");
    assert.ok(!cuentas.has(op.destination));
    cuentas.set(op.destination, { xlm: Number(op.startingBalance), usdc: null });
  }
  red.tandas.push(tx);
  return { status: "PENDING", hash: "x" };
};
rpc.Server.prototype.pollTransaction = async () => {
  await red.alConfirmar?.();
  return { status: "SUCCESS", ledger: 51 };
};
Horizon.Server.prototype.loadAccount = async (address) => {
  const { xlm, usdc } = cuentas.get(address);
  const { code, issuer } = stellar.getTestAsset();
  const linea = usdc === null ? [] : [{ asset_type: "credit_alphanum4", asset_code: code, asset_issuer: issuer, balance: usdc.toFixed(7) }];
  return { subentry_count: linea.length, num_sponsoring: 0, num_sponsored: 0, balances: [...linea, { asset_type: "native", balance: xlm.toFixed(7), selling_liabilities: "0.0000000" }] };
};
/** Aceptar y comprar USDC va por Horizon. */
Horizon.Server.prototype.submitTransaction = async (tx) => {
  for (const op of tx.operations) {
    if (op.type === "changeTrust") cuentas.get(op.source).usdc ??= 0;
    else if (op.type === "pathPaymentStrictReceive") cuentas.get(op.destination).usdc += Number(op.destAmount);
    else throw new Error(`operación inesperada: ${op.type}`);
  }
  red.compras.push(tx);
  return { hash: "h", successful: true, ledger: 7 };
};
globalThis.fetch = async (url) => {
  const { pathname, searchParams } = new URL(url);
  if (pathname === "/paths/strict-receive") {
    const xlm = Number(searchParams.get("destination_amount")) * 0.6;
    return { ok: true, json: async () => ({ _embedded: { records: [{ source_asset_type: "native", source_amount: xlm.toFixed(7), path: [] }] } }) };
  }
  const address = searchParams.get("addr");
  red.friendbot.push(address);
  cuentas.set(address, { xlm: 10_000, usdc: null });
  return { ok: true, text: async () => "" };
};

let n = 0;
const persona = async () => (await repo.upsertPerson({ name: `Persona ${++n}`, email: `repuesto-${n}@example.com` })).id;
const personas = (cuantas) => Promise.all(Array.from({ length: cuantas }, persona));
const deRepuesto = async () => (await getDb().all("SELECT public_key FROM spare_accounts")).map((fila) => fila.public_key);
const hasta = async (listo) => {
  for (let i = 0; i < 500 && !(await listo()); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(await listo(), "nunca pasó lo que se esperaba");
};

beforeEach(async () => {
  process.env.STELLAR_SPARE_ACCOUNTS = "40";
  delete process.env.RUMBO_CHAIN;
  despues.length = 0;
  cuentas.clear();
  cuentas.set(SPONSOR.publicKey(), { xlm: 10_000, usdc: null });
  Object.assign(red, { friendbot: [], tandas: [], compras: [], consultas: 0, caida: false, rechaza: false, alConfirmar: null });
  await getDb().run("DELETE FROM spare_accounts");
});

// ---------- Sin repuesto ----------

test("si todavía falta la migración 036, cada cuenta la crea friendbot y nadie nota nada", async () => {
  // Va primera: que la tabla está se recuerda.
  await getDb().exec("DROP TABLE spare_accounts");
  try {
    const { resultado: cuenta, lineas } = await capturarConsola(async () => {
      const suya = await cuentaPara(await persona());
      await yaContestado();
      return suya;
    });
    assert.deepEqual(red.friendbot, [cuenta]);
    assert.equal(red.tandas.length, 0, "tampoco se crean cuentas que no se podrían guardar");
    // SQLite migra al abrir: ahí una tabla que falta es un problema, y se anota.
    if (MOTOR !== "sqlite") assert.deepEqual(lineas, []);
  } finally {
    await getDb().exec(readFileSync(join(APP_DIR, "src", "server", MOTOR === "sqlite" ? "migrations" : "migrations-pg", "036-cuentas-de-repuesto.sql"), "utf8"));
  }
});

test("la primera vez no hay ninguna: esa persona va por friendbot, y las que se crean después son para las siguientes", async () => {
  const primera = await cuentaPara(await persona());
  assert.deepEqual([red.friendbot, red.tandas.length], [[primera], 0], "mientras se contesta no sale nada más");
  await yaContestado();
  assert.equal(await countSpares(), 40);
  const segunda = await cuentaPara(await persona());
  assert.deepEqual(red.friendbot, [primera], "la segunda ya no le pidió nada a friendbot");
  assert.ok(cuentas.has(segunda));
});

// ---------- Tomar una ----------

test("quien se inscribe toma una que ya existe: ni friendbot, ni una transacción, y su llave es la de esa cuenta", async () => {
  await fillSpares(40, 40);
  const antes = await deRepuesto();
  const quien = await persona();
  const cuenta = await cuentaPara(quien);
  await yaContestado();
  assert.ok(antes.includes(cuenta));
  assert.deepEqual([red.friendbot.length, red.tandas.length, red.compras.length], [0, 1, 0], "la única transacción es la tanda de antes");
  const guardada = await repo.getDevAccount(quien);
  assert.deepEqual([guardada.publicKey, guardada.funded, Keypair.fromSecret(guardada.secretKey).publicKey()], [cuenta, true, cuenta]);
  assert.deepEqual([await countSpares(), (await deRepuesto()).includes(cuenta)], [39, false], "ya no está de repuesto");
  assert.equal(await cuentaPara(quien), cuenta, "y en el próximo evento es la misma");
  assert.equal(await countSpares(), 39);
});

test("veinticinco personas a la vez con quince de repuesto: ninguna cuenta se repite, y las diez que faltan van por friendbot", async () => {
  await fillSpares(15, 15);
  const todas = await Promise.all((await personas(25)).map((quien) => cuentaPara(quien)));
  assert.equal(new Set(todas).size, 25);
  assert.equal(red.friendbot.length, 10);
  assert.ok(todas.every((cuenta) => cuentas.has(cuenta)));
  await yaContestado();
  assert.deepEqual([await countSpares(), red.tandas.length], [40, 2], "las veinticinco piden reponer, y sale una sola tanda");
});

test("dos pedidos a la vez de la misma persona usan una sola cuenta, y la otra queda para quien venga", async () => {
  await fillSpares(5, 5);
  const quien = await persona();
  const [a, b] = await Promise.all([cuentaPara(quien), cuentaPara(quien)]);
  assert.equal(a, b);
  assert.deepEqual([await countSpares(), red.friendbot.length], [4, 0]);
});

test("la entrada paga acepta el USDC y lo recibe en una sola transacción, que paga la patrocinadora", async () => {
  await fillSpares(40, 40);
  const cuenta = await cuentaPara(await persona(), 10);
  assert.deepEqual([red.friendbot.length, red.compras.length], [0, 1]);
  const [acepta, compra] = red.compras[0].operations;
  assert.deepEqual([acepta.type, acepta.source, compra.type, compra.source], ["changeTrust", cuenta, "pathPaymentStrictReceive", SPONSOR.publicKey()]);
  assert.equal(cuentas.get(cuenta).usdc, 20, "el mismo saldo inicial que cualquier cuenta nueva");
  await cuentaPara(await persona(), 50);
  assert.equal(Number(red.compras[1].operations[1].destAmount), 50, "y si la entrada cuesta más, lo que cuesta");
});

// ---------- La red de prueba se reinició ----------

test("con el mismo correo se inscribe después del reinicio sin cambiar de cuenta", async (t) => {
  const persona = { name: "Persona Prueba", email: "reinicio@example.com" };
  const { id } = await repo.upsertPerson(persona);
  await fillSpares(40, 40);
  const cuenta = await cuentaPara(id);
  await yaContestado();
  assert.equal((await repo.getDevAccount(id)).funded, true);
  cuentas.delete(cuenta);

  const evento = await createEventFromTemplate(repo, { template: "hackaton", lang: "es", name: "Después del reinicio", startsAtLocal: mananaALas9().slice(0, 16), place: "Santa Cruz", organizerName: "La comunidad" });
  assert.equal((await publishEvent(repo, evento, { deploy: async () => "CREINICIO" })).ok, true);
  const entrada = (await repo.listTicketTypes(evento.id)).find((tipo) => tipo.templateSlot === "attendee");
  t.mock.method(stellar.rumboPass, "status", async () => ({ has_pass: false }));
  t.mock.method(stellar.rumboPass, "register", async (_, address) => {
    if (!cuentas.has(address)) throw new Error("La cuenta no existe");
    return { hash: "h", ledger: 1, returnValue: 1, number: 1 };
  });
  const resultado = await enUnPedido(() => publicRegistration({ ...persona, slug: evento.slug, ticketTypeId: entrada.id, lang: "es", selfService: true }));
  assert.equal(resultado.kind, "created");
  assert.equal(resultado.pass.account, cuenta);
  await yaContestado();
  assert.deepEqual(red.friendbot, [cuenta]);
  assert.equal(await cuentaPara(id), cuenta);
  assert.equal(red.friendbot.length, 1);
  assert.equal(await countSpares(), 39);
});

test("si el nodo no contesta se sigue con la cuenta que hay: ni se vuelve a fondear ni se toma otra", async () => {
  await fillSpares(40, 40);
  const [id, nueva] = await personas(2);
  const cuenta = await cuentaPara(id);
  red.caida = true;
  assert.equal(await cuentaPara(id), cuenta);
  await cuentaPara(nueva);
  assert.deepEqual(red.friendbot, []);
  assert.equal(await countSpares(), 38);
});

test("saber si la cuenta sigue en la red es una sola pregunta, se inscriba por primera vez o vuelva", async () => {
  await fillSpares(40, 40);
  const id = await persona();
  for (const vez of ["primera", "otra"]) {
    red.consultas = 0;
    await cuentaPara(id);
    assert.equal(red.consultas, 1, vez);
  }
});

test("si la red de prueba se reinició, la persona tiene su cuenta igual, y las que quedaban se cambian por otras", async () => {
  await fillSpares(40, 40);
  const viejas = await deRepuesto();
  for (const vieja of viejas) cuentas.delete(vieja);
  const cuenta = await cuentaPara(await persona());
  assert.deepEqual(red.friendbot, [cuenta], "la creó friendbot, como a cualquiera");
  const { lineas } = await capturarConsola(yaContestado);
  assert.match(lineas.join("\n"), /39 cuentas de repuesto ya no están en la red/);
  const nuevas = await deRepuesto();
  assert.equal(nuevas.length, 40);
  assert.ok(nuevas.every((nueva) => !viejas.includes(nueva) && cuentas.has(nueva)));
});

test("si el nodo no contesta, no se descarta ninguna: no se sabe si existen", async () => {
  await fillSpares(10, 10);
  red.caida = true;
  await assert.rejects(fillSpares(40, 40), /no contesta/);
  assert.equal(await countSpares(), 10);
});

// ---------- Reponerlas ----------

test("se reponen recién cuando quedan menos de quince, hasta cuarenta, en una sola transacción", async () => {
  await fillSpares(16, 16);
  await cuentaPara(await persona());
  await yaContestado();
  assert.deepEqual([await countSpares(), red.tandas.length, red.consultas], [15, 1, 1], "con quince no se hace nada: al nodo se le pregunta solo por la cuenta de esa persona");
  await cuentaPara(await persona());
  await yaContestado();
  assert.equal(await countSpares(), 40);
  const { operations, signatures, source } = red.tandas[1];
  assert.equal(operations.length, 26);
  assert.deepEqual([...new Set(operations.map((op) => `${op.source} ${Number(op.startingBalance)}`))], [`${SPONSOR.publicKey()} ${Number(stellar.NEW_ACCOUNT_XLM)}`], "el XLM lo pone la patrocinadora");
  assert.deepEqual([source, signatures.length], [SPONSOR.publicKey(), 1], "sin canales la manda ella, con una firma");
});

test("con canales, la tanda la manda uno de ellos: no le ocupa el turno a la patrocinadora", async () => {
  const canales = [0, 1].map((i) => channelKey(SPONSOR, i).publicKey());
  for (const canal of canales) cuentas.set(canal, { xlm: 10_000, usdc: null });
  process.env.STELLAR_CHANNELS = "2";
  try {
    await fillSpares(40, 40);
    const [tx] = red.tandas;
    assert.ok(canales.includes(tx.source));
    assert.ok(tx.operations.every((op) => op.source === SPONSOR.publicKey()));
    for (const quien of [tx.source, SPONSOR.publicKey()]) assert.ok(tx.signatures.some((f) => Keypair.fromPublicKey(quien).verify(tx.hash(), f.signature.value ?? f.signature)), `firma ${quien}`);
  } finally {
    process.env.STELLAR_CHANNELS = "1";
  }
});

test("a mano se juntan más, de a cien por transacción", async () => {
  assert.equal(await fillSpares(230, 230), 230);
  assert.deepEqual(red.tandas.map((tx) => tx.operations.length), [100, 100, 30]);
  assert.equal(await countSpares(), 230);
  assert.equal(await fillSpares(230, 230), 0, "de nuevo no crea ninguna");
  assert.equal(red.consultas, 2, "y para revisarlas alcanzan dos preguntas");
});

test("dos servidores a la vez reponen una sola tanda", async () => {
  let soltar;
  red.alConfirmar = () => new Promise((r) => (soltar = r));
  const una = fillSpares(40, 40);
  await hasta(() => soltar);
  assert.equal(await fillSpares(40, 40), BUSY);
  soltar();
  assert.equal(await una, 40);
  assert.deepEqual([await countSpares(), red.tandas.length], [40, 1]);
});

test("si la red no toma la tanda no se guarda ninguna, la persona no se entera y la próxima lo vuelve a intentar", async () => {
  red.rechaza = true;
  await cuentaPara(await persona());
  const { lineas } = await capturarConsola(yaContestado);
  assert.match(lineas.join("\n"), /No se pudieron reponer/);
  assert.equal(await countSpares(), 0);
  red.rechaza = false;
  await cuentaPara(await persona());
  await yaContestado();
  assert.equal(await countSpares(), 40);
});

test("fuera de un pedido, como en un guion, empiezan en el momento y nadie las espera", async () => {
  let soltar;
  red.alConfirmar = () => new Promise((r) => (soltar = r));
  await refillSpares();
  await hasta(() => soltar);
  assert.equal(await countSpares(), 0);
  soltar();
  await hasta(async () => (await countSpares()) === 40);
});

test("publicar un evento también las junta", async (t) => {
  const anterior = process.env.RUMBO_DEPLOY_JSON;
  t.after(() => {
    if (anterior === undefined) delete process.env.RUMBO_DEPLOY_JSON;
    else process.env.RUMBO_DEPLOY_JSON = anterior;
  });
  process.env.RUMBO_DEPLOY_JSON = join(datos, "deploy.json");
  const accounts = { organizer: SPONSOR.publicKey(), treasury: SPONSOR.publicKey(), gate: stellar.getGate().publicKey() };
  writeFileSync(process.env.RUMBO_DEPLOY_JSON, JSON.stringify({ accounts, wasmHash: "00".repeat(32) }));
  // El contrato no se crea, porque acá no se simula. Las cuentas se juntan igual.
  rpc.Server.prototype.simulateTransaction = async () => {
    throw new Error("no se simula (de mentira)");
  };
  await assert.rejects(enUnPedido(() => networkProvisioner.deploy({ price: 0, capacity: 10, benefits: 1, organizerAccount: null })), /no se simula/);
  await yaContestado();
  assert.equal(await countSpares(), 40);
});

// ---------- Cuántas, y dónde no ----------

test("cuántas se juntan lo dice STELLAR_SPARE_ACCOUNTS: cuarenta si no dice nada, y ninguna con cero o con algo que no es un número", async () => {
  for (const [valor, cuantas] of [["", 40], ["0", 0], ["100", 100], ["99999", MAX_SPARES]]) {
    process.env.STELLAR_SPARE_ACCOUNTS = valor;
    assert.equal(spareTarget(), cuantas, `STELLAR_SPARE_ACCOUNTS=${valor}`);
  }
  const { lineas } = await capturarConsola(async () => {
    for (const valor of ["muchas", "-1", "2.5"]) {
      process.env.STELLAR_SPARE_ACCOUNTS = valor;
      assert.equal(spareTarget(), 0);
    }
  });
  assert.equal(lineas.filter((l) => l.includes("STELLAR_SPARE_ACCOUNTS")).length, 3, "y el registro lo dice");
  assert.deepEqual([40, 100, 1].map(refillBelow), [15, 38, 1]);
});

test("apagadas no se toman ni se reponen, y en Solana tampoco", async () => {
  await fillSpares(5, 5);
  for (const apagar of [{ STELLAR_SPARE_ACCOUNTS: "0" }, { STELLAR_SPARE_ACCOUNTS: "40", RUMBO_CHAIN: "solana" }]) {
    Object.assign(process.env, apagar);
    assert.equal(await takeSpareAccount(await persona()), null);
    await enUnPedido(() => refillSpares());
  }
  await cuentaPara(await persona());
  assert.equal(despues.length, 0, "no quedó nada para después");
  assert.deepEqual([await countSpares(), red.tandas.length, red.friendbot.length], [5, 1, 0]);
});

// ---------- Las llaves ----------

test("las llaves de repuesto se guardan cifradas, cada una atada a su fila, y al pasar a una persona se cifran con la suya", soloPg, async () => {
  await fillSpares(2, 2);
  const enClaro = /S[A-Z2-7]{55}/;
  const filas = await getDb().all("SELECT public_key, secret_key FROM spare_accounts");
  for (const fila of filas) assert.doesNotMatch(Buffer.from(fila.secret_key).toString("latin1"), enClaro);
  const [quien, otra] = await personas(2);
  const cuenta = await cuentaPara(quien);
  const deAntes = filas.find((fila) => fila.public_key === cuenta).secret_key;
  const suya = (await getDb().one("SELECT secret_key FROM dev_accounts WHERE person_id = ?", [quien])).secret_key;
  assert.notDeepEqual(Buffer.from(suya), Buffer.from(deAntes));

  // Con la llave de otra fila no se puede leer: se descarta, y a esa persona la cuenta se la crea friendbot.
  await getDb().run("UPDATE spare_accounts SET secret_key = ?", [deAntes]);
  const { resultado: creada, lineas } = await capturarConsola(() => cuentaPara(otra));
  assert.deepEqual([red.friendbot, await countSpares()], [[creada], 0]);
  assert.match(lineas.join("\n"), /no se pudo leer y se descarta/);
  assert.doesNotMatch(lineas.join("\n"), enClaro, "al registro no va ninguna llave");
});
