// Los canales: las cuentas por las que salen a la vez las llamadas a los contratos (src/server/canales.ts). Sin red:
// el nodo y friendbot son de mentira. Lo de varias instancias se prueba con dos grupos de canales que no comparten
// memoria, solo la base, y por eso corre con Postgres (pnpm test:pg).
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Account, Address, Keypair, SorobanDataBuilder, inspectAuthEntry, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { MOTOR, entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const SPONSOR = Keypair.random();
const PUERTA = Keypair.random();
const { ChannelPool, MAX_CHANNELS, channelCount, channelKey } = await import("../src/server/canales.ts");
const { acquireLease, releaseLease } = await import("../src/server/compartido.ts");
const { getDb } = await import("../src/server/base/index.ts");
const stellar = await import("../src/server/stellar.ts");
const { rumboVote } = await import("../src/server/voto/contrato.ts");

const soloPg = MOTOR === "sqlite" ? { skip: "solo con el motor Postgres (pnpm test:pg)" } : {};
const TURNO = { ttlMs: 5_000, renewMs: 1_000, waitMs: 10_000 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const canal = (n) => channelKey(SPONSOR, n).publicKey();
const numeroDe = (key) => Array.from({ length: MAX_CHANNELS }, (_, n) => canal(n)).indexOf(key.publicKey());

/** Una red donde los canales ya existen, salvo los que se saquen. */
function redDeCanales(xlm = 10_000) {
  const red = { saldos: new Map(Array.from({ length: MAX_CHANNELS }, (_, n) => [canal(n), xlm])), consultas: 0, fondeos: [], fund: async (address) => void red.saldos.set(address, 10_000) };
  red.network = {
    balances: async (addresses) => {
      red.consultas++;
      return new Map(addresses.filter((a) => red.saldos.has(a)).map((a) => [a, red.saldos.get(a)]));
    },
    fund: async (address) => {
      red.fondeos.push(address);
      return red.fund(address);
    },
  };
  return red;
}
const grupo = (count, red = redDeCanales()) => new ChannelPool(SPONSOR, count, red.network, TURNO);
const nadie = async () => assert.fail("no tenía que ir por la patrocinadora");

/** Un trabajo que anota por qué canal salió y cuántos hubo a la vez en el mismo. */
function contador() {
  const visto = { canales: [], ahora: new Map(), maximo: 0 };
  visto.trabajo = async (source) => {
    const n = numeroDe(source);
    visto.canales.push(n);
    visto.ahora.set(n, (visto.ahora.get(n) ?? 0) + 1);
    visto.maximo = Math.max(visto.maximo, visto.ahora.get(n));
    await sleep(15);
    visto.ahora.set(n, visto.ahora.get(n) - 1);
    return n;
  };
  return visto;
}

test("cuántos canales hay lo dice STELLAR_CHANNELS: ocho si no dice nada, ninguno con 0 o 1", () => {
  const antes = process.env.STELLAR_CHANNELS;
  try {
    for (const [valor, cuantos] of [["", 8], ["0", 0], ["1", 0], ["2", 2], ["12", 12], ["500", MAX_CHANNELS]]) {
      process.env.STELLAR_CHANNELS = valor;
      assert.equal(channelCount(), cuantos, `STELLAR_CHANNELS=${valor}`);
    }
    for (const valor of ["ocho", "-1", "2.5"]) {
      process.env.STELLAR_CHANNELS = valor;
      assert.throws(() => channelCount(), /STELLAR_CHANNELS/);
    }
  } finally {
    process.env.STELLAR_CHANNELS = antes;
  }
});

test("la llave de cada canal sale de la patrocinadora: siempre la misma, distinta por número y por servidor", () => {
  assert.equal(channelKey(SPONSOR, 3).secret(), channelKey(Keypair.fromSecret(SPONSOR.secret()), 3).secret());
  const todas = [SPONSOR, PUERTA].flatMap((k) => [k.publicKey(), channelKey(k, 0).publicKey(), channelKey(k, 1).publicKey()]);
  assert.equal(new Set(todas).size, todas.length);
});

test("dos pedidos a la vez van por canales distintos, y ocho por ocho", async () => {
  const dos = contador();
  const pool = grupo(2);
  await Promise.all([pool.run(dos.trabajo, nadie), pool.run(dos.trabajo, nadie)]);
  assert.deepEqual(dos.canales.sort(), [0, 1]);
  const ocho = contador();
  const grande = grupo(8);
  await Promise.all(Array.from({ length: 8 }, () => grande.run(ocho.trabajo, nadie)));
  assert.deepEqual(ocho.canales.sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test("con más pedidos que canales se espera al de menos fila, y ninguno se usa de a dos", async () => {
  const visto = contador();
  const pool = grupo(3);
  await Promise.all(Array.from({ length: 12 }, () => pool.run(visto.trabajo, nadie)));
  assert.equal(visto.maximo, 1, "nunca dos a la vez en el mismo canal");
  for (const n of [0, 1, 2]) assert.equal(visto.canales.filter((c) => c === n).length, 4, `el canal ${n} llevó su parte`);
});

test("entre instancias tampoco: dos servidores con los mismos canales no usan uno a la vez", soloPg, async () => {
  const visto = contador();
  const red = redDeCanales();
  const instancias = [grupo(3, red), grupo(3, red)];
  await Promise.all(Array.from({ length: 14 }, (_, i) => instancias[i % 2].run(visto.trabajo, nadie)));
  assert.equal(visto.canales.length, 14);
  assert.equal(visto.maximo, 1);
  assert.equal(await getDb().one("SELECT 1 AS yes FROM leases WHERE name LIKE 'channel:%'"), null, "al terminar quedan todos libres");
});

test("si otra instancia tiene un canal se usa otro, y si los tiene todos se espera", soloPg, async () => {
  const pool = grupo(2);
  const visto = contador();
  const cero = await acquireLease(getDb(), "channel:0", 30_000);
  assert.equal(await pool.run(visto.trabajo, nadie), 1);
  const uno = await acquireLease(getDb(), "channel:1", 30_000);
  const espera = Promise.all([pool.run(visto.trabajo, nadie), pool.run(visto.trabajo, nadie)]);
  await sleep(300);
  assert.equal(visto.canales.length, 1, "con los dos turnos tomados no salió nada");
  await releaseLease(getDb(), "channel:0", cero);
  await releaseLease(getDb(), "channel:1", uno);
  assert.deepEqual((await espera).sort(), [0, 1]);
});

test("si uno falla, el error es de quien lo pidió: los demás salen, y ese canal sigue sirviendo", async () => {
  const pool = grupo(3);
  const visto = contador();
  const finales = await Promise.allSettled(
    Array.from({ length: 6 }, (_, i) =>
      pool.run(async (source) => {
        await visto.trabajo(source);
        if (i === 0) throw new Error("se cayó");
        return i;
      }, nadie),
    ),
  );
  assert.deepEqual(finales.map((f) => f.value ?? f.reason.message), ["se cayó", 1, 2, 3, 4, 5]);
  assert.deepEqual([...new Set(visto.canales)].sort(), [0, 1, 2]);
});

test("un canal que espera a que venza su transacción no frena a los otros", async () => {
  const pool = grupo(2);
  let soltar;
  let trabado;
  const enDuda = pool.run((source) => new Promise((r) => ((trabado = numeroDe(source)), (soltar = r))), nadie);
  await sleep(20);
  const visto = contador();
  for (let i = 0; i < 4; i++) await pool.run(visto.trabajo, nadie);
  assert.deepEqual([...new Set(visto.canales)], [1 - trabado], "los cuatro fueron por el otro");
  soltar();
  await enDuda;
});

test("sin canales listos va por la patrocinadora, sin esperar a friendbot; cuando están, por ellos", async () => {
  const red = redDeCanales();
  red.saldos.clear();
  let contestar;
  const friendbot = new Promise((r) => (contestar = r));
  red.fund = async (address) => {
    await friendbot;
    if (address === canal(1)) throw new Error("friendbot no quiso (de mentira)");
    red.saldos.set(address, 10_000);
  };
  const pool = grupo(3, red);
  assert.equal(await pool.run(async () => assert.fail("todavía no hay canales"), async () => "patrocinadora"), "patrocinadora");
  assert.deepEqual(red.fondeos.sort(), [canal(0), canal(1), canal(2)].sort(), "los tres quedaron pidiéndose");
  contestar();
  await sleep(20);
  const visto = contador();
  await Promise.all(Array.from({ length: 4 }, () => pool.run(visto.trabajo, nadie)));
  assert.deepEqual([...new Set(visto.canales)].sort(), [0, 2], "el que friendbot no fondeó no se usa, y los demás siguen");
});

test("al que le queda poco XLM se lo recarga y se lo sigue usando; al que no le alcanza, no", async () => {
  const red = redDeCanales();
  red.saldos.set(canal(0), 300);
  red.saldos.set(canal(1), 2);
  red.fund = () => new Promise(() => {});
  const pool = grupo(2, red);
  const visto = contador();
  await Promise.all([pool.run(visto.trabajo, nadie), pool.run(visto.trabajo, nadie)]);
  assert.deepEqual(visto.canales, [0, 0]);
  assert.deepEqual(red.fondeos.sort(), [canal(0), canal(1)].sort());
  assert.equal(red.consultas, 1, "los saldos se miran una vez por minuto, no en cada pedido");
});

test("si el nodo no contesta por los canales, va por la patrocinadora y el próximo pedido vuelve a mirar", async () => {
  const red = redDeCanales();
  const { balances } = red.network;
  red.network.balances = async () => {
    throw new Error("sin red (de mentira)");
  };
  const pool = grupo(2, red);
  assert.equal(await pool.run(nadie, async () => "patrocinadora"), "patrocinadora");
  red.network.balances = balances;
  assert.equal(typeof (await pool.run(contador().trabajo, nadie)), "number");
});

// ---------- Con stellar.ts: qué cuenta manda y quién firma ----------

const CONTRATO = "CDFEACWFAV46UTACPXRLTGJI6S3HM4CCLAW5J3KMAP46FWHOUR5SXIPG";
const nodo = {};
/** Lo que contesta el nodo al simular: el contrato le pide autorización a `pide`. Si es la fuente, alcanza con el sobre, como en la red. */
function autorizacion(tx) {
  const { func } = tx.operations[0];
  const rootInvocation = new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(func.value), subInvocations: [] });
  const credentials =
    nodo.pide === tx.source
      ? xdr.SorobanCredentials.sorobanCredentialsSourceAccount()
      : xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address: new Address(nodo.pide).toScAddress(), nonce: 7n, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }));
  return new xdr.SorobanAuthorizationEntry({ credentials, rootInvocation });
}
rpc.Server.prototype.getAccount = async (address) => new Account(address, "100");
rpc.Server.prototype.getLedgerEntries = async (...keys) => {
  nodo.consultas++;
  return { latestLedger: 50, entries: keys.map((key) => ({ key, val: { type: "account", value: { balance: 10_000n * 10_000_000n } } })) };
};
rpc.Server.prototype.simulateTransaction = async (tx) => ({
  _parsed: true,
  latestLedger: 50,
  minResourceFee: "1000000",
  transactionData: new SorobanDataBuilder().setResources(1_000_000, 0, 500).setResourceFee(1_000_000),
  events: [],
  result: { auth: [autorizacion(tx)], retval: xdr.ScVal.scvU32(1) },
});
rpc.Server.prototype.sendTransaction = async (tx) => {
  nodo.mandadas.push(tx);
  return { status: "PENDING", hash: Buffer.from(tx.hash()).toString("hex") };
};
rpc.Server.prototype.pollTransaction = async () => nodo.finales.shift() ?? { status: "SUCCESS", ledger: 51, returnValue: xdr.ScVal.scvU32(1) };

beforeEach(() => {
  Object.assign(nodo, { pide: PUERTA.publicKey(), mandadas: [], finales: [], consultas: 0 });
  Object.assign(process.env, { STELLAR_CHANNELS: "8", STELLAR_SPONSOR_SECRET: SPONSOR.secret(), STELLAR_GATE_SECRET: PUERTA.secret() });
  globalThis.__rumboChannels = undefined;
});

/** A nombre de quién va la autorización y si la firmó con su llave (null si alcanza con el sobre). El sobre lo firma la fuente. */
function firmas(tx) {
  assert.equal(tx.signatures.length, 1, "el sobre lo firma solo la fuente");
  assert.ok(Keypair.fromPublicKey(tx.source).verify(tx.hash(), tx.signatures[0].signature.value ?? tx.signatures[0].signature), "y es la fuente");
  const [entry] = tx.operations[0].auth;
  const { address } = inspectAuthEntry(entry);
  if (!address) return null;
  const [{ public_key }] = scValToNative(entry.credentials.value.signature);
  return { cuenta: address, llave: Keypair.fromPublicKey(address).rawPublicKey().every((b, i) => b === public_key[i]) };
}

test("con un canal de fuente, la puerta firma aparte la entrada y el canje", async () => {
  await stellar.rumboPass.checkIn(CONTRATO, SPONSOR.publicKey());
  await stellar.rumboPass.redeem(CONTRATO, SPONSOR.publicKey(), 0);
  assert.equal(nodo.mandadas.length, 2);
  for (const tx of nodo.mandadas) {
    assert.ok(numeroDe(Keypair.fromPublicKey(tx.source)) >= 0, "la manda un canal");
    assert.deepEqual(firmas(tx), { cuenta: PUERTA.publicKey(), llave: true });
  }
});

test("si la puerta es la patrocinadora, también firma aparte; y quien administra, el cierre de la votación", async () => {
  delete process.env.STELLAR_GATE_SECRET;
  nodo.pide = SPONSOR.publicKey();
  await stellar.rumboPass.checkIn(CONTRATO, PUERTA.publicKey());
  await rumboVote.close(CONTRATO);
  assert.equal(nodo.mandadas.length, 2);
  for (const tx of nodo.mandadas) {
    assert.notEqual(tx.source, SPONSOR.publicKey());
    assert.deepEqual(firmas(tx), { cuenta: SPONSOR.publicKey(), llave: true });
  }
});

test("con STELLAR_CHANNELS=1 todo va por la patrocinadora, y nadie pregunta por canales", async () => {
  process.env.STELLAR_CHANNELS = "1";
  delete process.env.STELLAR_GATE_SECRET;
  nodo.pide = SPONSOR.publicKey();
  stellar.prepareChannels();
  await Promise.all([stellar.rumboPass.checkIn(CONTRATO, PUERTA.publicKey()), stellar.rumboPass.redeem(CONTRATO, PUERTA.publicKey(), 0), rumboVote.close(CONTRATO)]);
  assert.deepEqual(nodo.mandadas.map((tx) => tx.source), Array(3).fill(SPONSOR.publicKey()));
  assert.deepEqual(nodo.mandadas.map(firmas), [null, null, null], "es la fuente: alcanza con la firma del sobre");
  assert.equal(nodo.consultas, 0);
});

test("cada transacción declara más recursos y más comisión que lo que gastó la simulación", async () => {
  await stellar.rumboPass.checkIn(CONTRATO, SPONSOR.publicKey());
  const { resources, resourceFee } = nodo.mandadas[0].toEnvelope().value.tx.ext.value;
  assert.deepEqual([Number(resources.instructions), Number(resources.writeBytes), Number(resourceFee)], [1_250_000, 500 + 2048, 1_300_000]);
});

test("si entró y falló sin un motivo del contrato, se simula y se manda una vez más; con motivo, no", async () => {
  const falla = { status: "FAILED", ledger: 51, resultXdr: { result: { type: "txFailed" } } };
  nodo.finales = [falla];
  const hashes = [];
  await stellar.rumboPass.checkIn(CONTRATO, SPONSOR.publicKey(), { onSubmitted: (hash) => void hashes.push(hash) });
  assert.equal(nodo.mandadas.length, 2);
  assert.equal(nodo.mandadas[0].source, nodo.mandadas[1].source, "por el mismo canal, sin soltarlo");
  assert.equal(hashes.length, 2, "el escáner se entera del hash de la segunda");

  nodo.finales = [falla, falla];
  await assert.rejects(stellar.rumboPass.checkIn(CONTRATO, SPONSOR.publicKey()), /falló en la red/);
  assert.equal(nodo.mandadas.length, 4, "una sola vez más");

  // Dos puertas a la vez con el mismo pase: el contrato dijo por qué, y mandarla de nuevo no cambia nada.
  const repetida = xdr.DiagnosticEvent.fromXDR("AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAAAAEAAAAAQ==", "base64");
  nodo.finales = [{ ...falla, diagnosticEventsXdr: [repetida] }];
  await assert.rejects(stellar.rumboPass.checkIn(CONTRATO, SPONSOR.publicKey()), (e) => e.errorName === "AlreadyCheckedIn");
  assert.equal(nodo.mandadas.length, 5);
});
