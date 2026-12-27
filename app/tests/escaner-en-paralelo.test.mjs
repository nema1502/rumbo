// La cola de un celular sale por varias cuentas a la vez (processScanItems con más de un carril, src/server/escaner.ts).
// Lo que no puede cambiar: lo de una misma persona va en orden, el mismo registro no va dos veces, un error es solo de
// quien lo tuvo y el tope de un beneficio se avisa una vez por cada uno de más. Con una sola cuenta, todo de a uno.
// Sin red: el contrato es de mentira y anota cuántos lo llaman a la vez.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { ContractError, rumboPass, sendingLanes } = await import("../src/server/stellar.ts");
const { processScanItems } = await import("../src/server/escaner.ts");
const { ensureStationCodes } = await import("../src/server/panel.ts");
const { createStand } = await import("../src/server/stands.ts");
const { GATE_STATION, STOCK_EXCEEDED, SYNC_BATCH_SIZE, nextBatchSize } = await import("../src/lib/escaner-api.ts");
const { POST: sync } = await import("../src/app/api/scan/sync/route.ts");

const repo = getRepo();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * El contrato: cada cuenta entra una vez y canjea cada beneficio una vez. `falla` dice qué cuentas no llegan a la red.
 * Con `juntas`, las llamadas se esperan entre sí hasta ser esa cantidad: así, cuántas van a la vez no depende de lo rápida
 * que sea la máquina. Si nunca llegan a ser tantas, a los dos segundos siguen y la prueba lo ve en `maximo`.
 */
function contrato({ falla = [], juntas = 1 } = {}) {
  const red = { pasos: [], ahora: 0, maximo: 0, juntas, deQuien: new Set(), hecho: new Set() };
  const llamar = async (que, account, hooks, codigoDoble) => {
    assert.ok(!red.deQuien.has(account), "nunca dos cosas de la misma persona a la vez");
    red.deQuien.add(account);
    red.maximo = Math.max(red.maximo, ++red.ahora);
    red.pasos.push(`sale ${que} ${account}`);
    try {
      if (red.hecho.has(`${que} ${account}`)) throw new ContractError("ya estaba", codigoDoble);
      await hooks.onSubmitted?.(`tx-${que}-${account}`);
      for (const limite = Date.now() + 2000; red.maximo < red.juntas && Date.now() < limite; ) await sleep(5);
      await sleep(10 + Math.random() * 20);
      if (falla.includes(account)) throw new ContractError("no se confirmó a tiempo", null);
      red.hecho.add(`${que} ${account}`);
      return { hash: `tx-${que}-${account}` };
    } finally {
      red.pasos.push(`llega ${que} ${account}`);
      red.ahora--;
      red.deQuien.delete(account);
    }
  };
  red.chain = {
    checkIn: (_contract, account, hooks) => llamar("entrada", account, hooks, 4),
    redeem: (_contract, account, _benefit, hooks) => llamar("canje", account, hooks, 6),
    outcome: async () => "missing",
  };
  return red;
}

/** Un evento con `cuantas` personas, y cómo se lee a cada una. La hora de cada lectura es un segundo después de la anterior. */
async function gente(cuantas) {
  const datos = await eventoDePrueba(repo);
  const pases = [];
  for (let i = 0; i < cuantas; i++) pases.push((await paseDePrueba(repo, datos, { name: `Persona ${i}`, account: `G${datos.event.id.slice(0, 6)}${i}` })).pass);
  const inicio = Date.now() - 600_000;
  let n = 0;
  const lectura = async (pass, extra = {}) => {
    n++;
    return { clientId: `${datos.event.id.slice(0, 8)}-${n}`, action: "checkin", passId: pass.id, benefitId: null, scannedAt: new Date(inicio + n * 1000).toISOString(), scannerId: "celular", qr: await qrImpreso(datos.event.id, pass.id), ...extra };
  };
  const mesa = { id: datos.lunch.id, kind: "benefit", name: datos.lunch.name, place: null };
  return { ...datos, pases, lectura, mesa, canje: (pass, extra) => lectura(pass, { action: "redeem", benefitId: datos.lunch.id, ...extra }) };
}
const estados = (resultados) => resultados.map((r) => r.status);

test("salen tantas a la vez como cuentas hay, ni una más, y se contesta en el orden de siempre", async () => {
  const { event, pases, lectura } = await gente(10);
  const lote = await Promise.all(pases.map((p) => lectura(p)));
  const red = contrato({ juntas: 4 });
  const resultados = await processScanItems(repo, event, GATE_STATION, [...lote].reverse(), red.chain, 4);
  assert.equal(red.maximo, 4);
  assert.deepEqual(resultados.map((r) => r.clientId), lote.map((i) => i.clientId), "por hora de lectura");
  assert.deepEqual(resultados.map((r) => r.txHash), pases.map((p) => `tx-entrada-${p.account}`), "a cada una, su transacción");
  for (const p of pases) assert.equal((await repo.getPass(p.id)).status, "checked_in");
});

test("con una sola cuenta es como siempre: de a una y en orden, y es lo que pasa si no se dice cuántas", async () => {
  for (const carriles of [[1], []]) {
    const { event, pases, lectura } = await gente(4);
    const red = contrato();
    // La primera persona se leyó dos veces: su segunda lectura espera su lugar, no se adelanta.
    const lote = [await lectura(pases[0]), await lectura(pases[1]), await lectura(pases[0]), await lectura(pases[2]), await lectura(pases[3])];
    const resultados = await processScanItems(repo, event, GATE_STATION, lote, red.chain, ...carriles);
    const orden = [0, 1, 0, 2, 3].map((i) => pases[i].account);
    assert.deepEqual(red.pasos, orden.flatMap((a) => [`sale entrada ${a}`, `llega entrada ${a}`]));
    assert.deepEqual(estados(resultados), ["synced", "synced", "duplicate", "synced", "synced"]);
  }
});

test("lo de una misma persona va en orden aunque sobren cuentas: la primera lectura entra y la otra es el doble", async () => {
  const { event, pases, lectura } = await gente(3);
  const primera = await lectura(pases[0]);
  const lote = [await lectura(pases[0]), await lectura(pases[1]), primera, await lectura(pases[2])];
  const red = contrato();
  const resultados = await processScanItems(repo, event, GATE_STATION, lote, red.chain, 8);
  const deElla = resultados.filter((r) => [lote[0], primera].some((i) => i.clientId === r.clientId));
  assert.deepEqual(deElla.map((r) => [r.clientId, r.status]), [[primera.clientId, "synced"], [lote[0].clientId, "duplicate"]]);
  assert.equal(resultados.filter((r) => r.status === "synced").length, 3);
});

test("la entrada va antes que el canje, y el mismo canje leído dos veces en la mesa se hace una vez", async () => {
  const { event, pases, lectura, canje, mesa } = await gente(2);
  // En la puerta un canje no corresponde: se contesta después de las entradas y no llega a la red.
  const enLaPuerta = [await canje(pases[0]), await lectura(pases[0])];
  const red = contrato();
  assert.deepEqual((await processScanItems(repo, event, GATE_STATION, enLaPuerta, red.chain, 8)).map((r) => [r.clientId, r.status]), [
    [enLaPuerta[1].clientId, "synced"],
    [enLaPuerta[0].clientId, "rejected"],
  ]);
  const enLaMesa = [await canje(pases[0]), await canje(pases[0]), await canje(pases[1])];
  assert.deepEqual(estados(await processScanItems(repo, event, mesa, enLaMesa, red.chain, 8)), ["synced", "duplicate", "synced"]);
});

test("una que falla en el medio no toca a las demás, y después sale sola", async () => {
  const { event, pases, lectura } = await gente(6);
  const lote = await Promise.all(pases.map((p) => lectura(p)));
  const mala = contrato({ falla: [pases[2].account] });
  const resultados = await processScanItems(repo, event, GATE_STATION, lote, mala.chain, 3);
  assert.deepEqual(estados(resultados), ["synced", "synced", "retry", "synced", "synced", "synced"]);
  assert.equal((await repo.getPass(pases[2].id)).status, "active");
  // Venció sin entrar: el mismo registro se manda de nuevo.
  const [fila] = await repo.listCheckInsForPass(pases[2].id);
  await repo.markCheckIn(fila.id, { txSentAt: new Date(Date.now() - 600_000).toISOString() });
  const otraVez = contrato();
  assert.deepEqual(estados(await processScanItems(repo, event, GATE_STATION, lote, otraVez.chain, 3)), Array(6).fill("synced"));
  assert.deepEqual(otraVez.pasos, [`sale entrada ${pases[2].account}`, `llega entrada ${pases[2].account}`], "las otras ya estaban");
});

test("quien fue dado de baja no entra, y los que van a su lado sí", async () => {
  const { event, pases, lectura } = await gente(3);
  await repo.revokePass(event.id, pases[1].id);
  const lote = await Promise.all(pases.map((p) => lectura(p)));
  assert.deepEqual(estados(await processScanItems(repo, event, GATE_STATION, lote, contrato().chain, 8)), ["synced", "rejected", "synced"]);
});

test("el mismo registro dos veces en el lote va una vez a la red; con el pase de otra persona, se rechaza", async () => {
  const { event, pases, lectura } = await gente(2);
  const una = await lectura(pases[0]);
  const ajena = await lectura(pases[1], { clientId: una.clientId });
  const red = contrato();
  const resultados = await processScanItems(repo, event, GATE_STATION, [una, { ...una }, ajena], red.chain, 8);
  assert.deepEqual(estados(resultados), ["synced", "synced", "rejected"]);
  assert.equal(resultados[0].txHash, resultados[1].txHash);
  assert.equal(red.pasos.length, 2);
  assert.equal((await repo.listCheckInsForPass(pases[0].id)).length, 1);
});

test("con tope, los canjes que entran a la vez avisan justo los que se pasaron", async () => {
  const { event, pases, canje, mesa, lunch } = await gente(7);
  await repo.updateBenefit(lunch.id, { stock: 4 });
  const lote = await Promise.all(pases.map((p) => canje(p)));
  const resultados = await processScanItems(repo, event, mesa, lote, contrato().chain, 7);
  assert.deepEqual(estados(resultados), Array(7).fill("synced"), "lo entregado queda registrado igual");
  assert.equal(resultados.filter((r) => r.error === STOCK_EXCEEDED).length, 3);
  assert.equal(await repo.countRedeemed(lunch.id), 7);
});

// ---------- Cuántos puede mandar el escáner la próxima vez ----------

test("el escáner sube a lo que dice el servidor solo si el pedido salió entero", () => {
  const results = (...estados) => estados.map((status, i) => ({ clientId: `${i}`, status, txHash: null, error: null }));
  assert.equal(nextBatchSize(2, { results: results("synced", "duplicate", "rejected"), batch: 8 }), 8);
  assert.equal(nextBatchSize(2, { results: results("synced", "retry"), batch: 8 }), 2, "con la red lenta sigue de a pocos");
  assert.equal(nextBatchSize(8, { results: results("retry"), batch: 2 }), 2, "bajar, baja siempre");
  assert.equal(nextBatchSize(8, { results: results("synced", "retry"), batch: 8 }), 8);
  assert.equal(nextBatchSize(4, { results: [] }), 4, "si no viene, sigue con lo que sabía");
});

/** Un servidor con ocho canales pedidos, de los que hay `listos`. Al mirarlos aparecen `alMirar`. */
function canales(listos, alMirar = listos) {
  const patrocinadora = Keypair.random();
  Object.assign(process.env, { STELLAR_CHANNELS: "8", STELLAR_SPONSOR_SECRET: patrocinadora.secret() });
  const pool = { readyCount: listos, miradas: 0, check: async () => ((pool.readyCount = alMirar), void pool.miradas++) };
  globalThis.__rumboChannels = { id: `${patrocinadora.publicKey()}:8`, pool };
  return pool;
}
afterEach(() => {
  process.env.STELLAR_CHANNELS = "1";
  delete process.env.STELLAR_SPONSOR_SECRET;
  delete process.env.RUMBO_CHAIN;
  globalThis.__rumboChannels = undefined;
});

test("salen a la vez las que tengan un canal listo; con una sola cuenta, en Solana o si algo está mal puesto, de a una", async () => {
  const listos = canales(6);
  assert.deepEqual([await sendingLanes(), listos.miradas], [6, 0], "si ya se conocen no se vuelve a preguntar");
  const recienPrendido = canales(0, 8);
  assert.deepEqual([await sendingLanes(), recienPrendido.miradas], [8, 1]);
  canales(0, 0);
  assert.equal(await sendingLanes(), 1, "ninguno todavía: va por la patrocinadora");
  canales(8);
  process.env.RUMBO_CHAIN = "solana";
  assert.equal(await sendingLanes(), 1);
  delete process.env.RUMBO_CHAIN;
  for (const valor of ["0", "1", "ocho"]) {
    process.env.STELLAR_CHANNELS = valor;
    assert.equal(await sendingLanes(), 1, `STELLAR_CHANNELS=${valor}`);
  }
});

test("la respuesta le dice al escáner cuántos mandar: los canales listos, dos con una sola cuenta, y nada si no mandó nada", async (t) => {
  const { event, pases, lectura } = await gente(6);
  await createStand(event, { name: "Nube" }, repo);
  const codigos = await ensureStationCodes(event, repo);
  const [puerta, stand] = ["gate", "stand"].map((kind) => codigos.find((c) => c.kind === kind).code);
  const red = contrato();
  t.mock.method(rumboPass, "checkIn", red.chain.checkIn);
  const mandar = async (code, items) => (await sync(await pedido("http://localhost/api/scan/sync", { body: { code, items, snapshot: false } }))).json();

  const una = await mandar(puerta, [await lectura(pases[0]), await lectura(pases[1])]);
  assert.deepEqual([estados(una.results), una.batch, red.maximo], [["synced", "synced"], SYNC_BATCH_SIZE, 1]);
  canales(4);
  red.juntas = 4;
  const varias = await mandar(puerta, await Promise.all(pases.slice(2).map((p) => lectura(p))));
  assert.deepEqual([estados(varias.results), varias.batch, red.maximo], [Array(4).fill("synced"), 4, 4]);
  assert.equal("batch" in (await mandar(puerta, [])), false);
  const visita = await mandar(stand, [await lectura(pases[0], { action: "visit" })]);
  assert.deepEqual([estados(visita.results), "batch" in visita], [["synced"], false], "un stand no va a la red");
});
