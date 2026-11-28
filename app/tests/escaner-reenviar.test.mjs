import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { ContractError } = await import("../src/server/stellar.ts");
const { processScanItems } = await import("../src/server/escaner.ts");
const { GATE_STATION } = await import("../src/lib/escaner-api.ts");
const repo = getRepo();
let n = 0;

async function preparar() {
  const datos = await eventoDePrueba(repo, { slug: `reenviar-${++n}` });
  const { pass } = await paseDePrueba(repo, datos);
  return { ...datos, pass };
}
function redDeMentira() {
  const red = { llamadas: [], consultas: [], adentro: new Set(), canjes: new Set(), resultados: new Map(), activa: false };
  async function enviar(tipo, account, benefit, hooks) {
    assert.equal(red.activa, false, "los envíos son secuenciales");
    red.activa = true;
    try {
      red.llamadas.push([tipo, account, benefit]);
      await Promise.resolve();
      if (tipo === "redeem" && !red.adentro.has(account)) throw new ContractError("Sin entrada", 5);
      const clave = `${account}:${benefit}`;
      if (tipo === "checkin" && red.adentro.has(account)) throw new ContractError("Doble", 4);
      if (tipo === "redeem" && red.canjes.has(clave)) throw new ContractError("Doble", 6);
      const hash = `tx-${red.llamadas.length}`;
      await hooks.onSubmitted?.(hash);
      if (tipo === "checkin") red.adentro.add(account);
      else red.canjes.add(clave);
      red.resultados.set(hash, "success");
      return { hash };
    } finally { red.activa = false; }
  }
  red.chain = {
    checkIn: (_contract, account, hooks) => enviar("checkin", account, null, hooks),
    redeem: (_contract, account, benefit, hooks) => enviar("redeem", account, benefit, hooks),
    outcome: async (hash) => { red.consultas.push(hash); return red.resultados.get(hash) ?? "missing"; },
  };
  return red;
}
async function guardar(datos, action, suffix, pass = datos.pass, extra = {}) {
  const input = { eventId: datos.event.id, passId: pass.id, clientId: `${datos.event.slug}-${suffix}`, scannerId: "puesto-original", via: "printed", scannedAt: new Date().toISOString(), ...extra };
  return action === "checkin" ? repo.recordCheckIn(input) : repo.recordRedemption({ ...input, benefitId: datos.lunch.id });
}
async function ejecutar(args, red) {
  const { main } = await import("../scripts/sincronizar-pendientes.mjs");
  const stdout = [], stderr = [];
  let abiertas = 0, cerradas = 0;
  const code = await main(args, {
    open: async () => { abiertas++; return { repo, chain: red.chain, close: async () => { cerradas++; } }; },
    stdout: (s) => stdout.push(s), stderr: (s) => stderr.push(s),
  });
  return { code, stdout, stderr, abiertas, cerradas };
}
const filas = async (event) => [...await repo.listCheckIns(event.id), ...await repo.listRedemptions(event.id)];
const resultado = (row, action, status, txHash = null, error = null) => ({ id: row.id, clientId: row.clientId, action, status, txHash, error });
const salida = (event, results) => [JSON.stringify({ eventId: event.id, event: event.slug, results })];

test("CLI: dos pendientes sincronizados, uno sin entrada listado, otro evento intacto; repetir no duplica", async () => {
  const datos = await preparar(), otro = await preparar();
  const ausente = (await paseDePrueba(repo, datos)).pass;
  // El canje se guardó primero: la recuperación igual manda las entradas antes.
  const canje = await guardar(datos, "redeem", "canje");
  const entrada = await guardar(datos, "checkin", "entrada");
  const sinEntrada = await guardar(datos, "redeem", "sin-entrada", ausente);
  await guardar(otro, "checkin", "otro");
  const ajenas = await filas(otro.event), antes = await filas(datos.event);
  const red = redDeMentira();
  const r = await ejecutar(["--evento", datos.event.slug], red);
  assert.deepEqual(r, { code: 1, stdout: salida(datos.event, [resultado(entrada, "checkin", "synced", "tx-1"), resultado(canje, "redeem", "synced", "tx-2"), resultado(sinEntrada, "redeem", "retry", null, "NotCheckedIn")]), stderr: [], abiertas: 1, cerradas: 1 });
  assert.deepEqual(red.llamadas, [["checkin", datos.pass.account, null], ["redeem", datos.pass.account, 0], ["redeem", ausente.account, 0]]);
  const despues = await filas(datos.event);
  assert.equal(despues.length, 3);
  for (const row of despues) {
    const original = antes.find((r) => r.id === row.id);
    for (const key of ["clientId", "passId", "scannedAt", "receivedAt", "via", "scannerId"]) assert.equal(row[key], original[key]);
    assert.equal(row.duplicate, false);
  }
  assert.equal(despues.filter((r) => r.synced).length, 2);
  assert.deepEqual(await filas(otro.event), ajenas);
  assert.equal((await repo.getPass(ausente.id)).status, "active");
  assert.deepEqual(await repo.listCheckInsForPass(ausente.id), []);
  const segunda = await ejecutar(["--evento", datos.event.slug], red);
  assert.deepEqual(segunda, { code: 1, stdout: salida(datos.event, [resultado(sinEntrada, "redeem", "retry", null, "NotCheckedIn")]), stderr: [], abiertas: 1, cerradas: 1 });
  assert.equal(red.llamadas.length, 4);
  assert.equal(red.canjes.size, 1);
  assert.equal(red.adentro.size, 1);
});

test("CLI: consulta el hash anterior de entrada y canje, NOT_FOUND transitorio no reenvía", async () => {
  for (const action of ["checkin", "redeem"]) {
    const datos = await preparar(), red = redDeMentira();
    const row = await guardar(datos, action, "ambiguo");
    const mark = action === "checkin" ? repo.markCheckIn.bind(repo) : repo.markRedemption.bind(repo);
    await mark(row.id, { txHash: "original", txSentAt: new Date().toISOString() });
    const antes = await filas(datos.event);
    const pendiente = await ejecutar(["--evento", datos.event.slug], red);
    assert.deepEqual(pendiente, { code: 1, stdout: salida(datos.event, [resultado(row, action, "retry", null, "en curso")]), stderr: [], abiertas: 1, cerradas: 1 });
    assert.deepEqual(await filas(datos.event), antes);
    red.resultados.set("original", "success");
    const listo = await ejecutar(["--evento", datos.event.slug], red);
    assert.deepEqual(listo, { code: 0, stdout: salida(datos.event, [resultado(row, action, "synced", "original")]), stderr: [], abiertas: 1, cerradas: 1 });
    assert.deepEqual(red.consultas, ["original", "original"]);
    assert.deepEqual(red.llamadas, []);
    assert.equal((await filas(datos.event))[0].duplicate, false);
  }
});

test("CLI: sin clientId o con rechazo permanente lista sin enviar; sincronizados y dobles no se reintentan", async () => {
  const datos = await preparar(), red = redDeMentira();
  const sinId = await guardar(datos, "checkin", "sin-id", datos.pass, { clientId: null });
  const rechazo = await guardar(datos, "redeem", "rechazado");
  await repo.markRedemption(rechazo.id, { error: "NoPass" });
  const doble = await guardar(datos, "checkin", "doble");
  await repo.markCheckIn(doble.id, { duplicate: true });
  const listo = await guardar(datos, "redeem", "listo");
  await repo.markRedemption(listo.id, { synced: true });
  const antes = await filas(datos.event);
  const r = await ejecutar(["--evento", datos.event.slug], red);
  assert.deepEqual(r, { code: 1, stdout: salida(datos.event, [resultado(sinId, "checkin", "rejected", null, "registro sin clientId"), resultado(rechazo, "redeem", "rejected", null, "NoPass")]), stderr: [], abiertas: 1, cerradas: 1 });
  assert.deepEqual(await filas(datos.event), antes);
  assert.deepEqual(red.llamadas, []);
});

test("CLI: ayuda e invocaciones inválidas no abren datos; evento inexistente no toca filas", async () => {
  const { HELP } = await import("../scripts/sincronizar-pendientes.mjs");
  const datos = await preparar(), red = redDeMentira();
  await guardar(datos, "checkin", "protegida");
  const antes = await filas(datos.event);
  assert.deepEqual(await ejecutar(["--help"], red), { code: 0, stdout: [HELP], stderr: [], abiertas: 0, cerradas: 0 });
  for (const args of [[], ["--evento"], ["--evento", ""], ["--evento", "../otro"], ["--evento", datos.event.slug, "--force"], ["--evento", datos.event.slug, "--evento", "otro"], ["--help", "--evento", datos.event.slug]]) {
    assert.deepEqual(await ejecutar(args, red), { code: 2, stdout: [], stderr: ["Uso inválido. Consultá --help."], abiertas: 0, cerradas: 0 });
  }
  assert.deepEqual(await ejecutar(["--evento", "no-existe"], red), { code: 2, stdout: [], stderr: ["Evento inexistente."], abiertas: 1, cerradas: 1 });
  assert.deepEqual(await filas(datos.event), antes);
  assert.deepEqual(red.llamadas, []);
});

test("CLI: una fila cuyo pase es de otro evento se rechaza sin escribir ni enviar", async () => {
  const datos = await preparar(), otro = await preparar(), red = redDeMentira();
  const row = await guardar(datos, "checkin", "cruzada", otro.pass);
  const antes = await filas(datos.event), ajenas = await filas(otro.event);
  assert.deepEqual(await ejecutar(["--evento", datos.event.slug], red), { code: 1, stdout: salida(datos.event, [resultado(row, "checkin", "rejected", null, "pase desconocido o sin activar")]), stderr: [], abiertas: 1, cerradas: 1 });
  assert.deepEqual(await filas(datos.event), antes);
  assert.deepEqual(await filas(otro.event), ajenas);
  assert.equal((await repo.getPass(otro.pass.id)).status, "active");
  assert.deepEqual(red.llamadas, []);
});

test("CLI: el rechazo del contrato queda listado y no se fuerza al repetir", async () => {
  const datos = await preparar(), red = redDeMentira();
  const row = await guardar(datos, "redeem", "sin-beneficio");
  let enviados = 0;
  red.chain.redeem = async () => { enviados++; throw new ContractError("Sin beneficio", 7); };
  const antes = await filas(datos.event);
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await ejecutar(["--evento", datos.event.slug], red), { code: 1, stdout: salida(datos.event, [resultado(row, "redeem", "rejected", null, "NoSuchBenefit")]), stderr: [], abiertas: 1, cerradas: 1 });
    assert.deepEqual(await filas(datos.event), antes.map((r) => ({ ...r, error: "NoSuchBenefit" })));
  }
  assert.equal(enviados, 1);
  assert.deepEqual(await repo.listCheckInsForPass(datos.pass.id), []);
});

test("PRESERVE: la sincronización pública sigue exigiendo QR y reintentar el mismo clientId no duplica", async () => {
  const datos = await preparar(), red = redDeMentira();
  const item = { clientId: "publico", passId: datos.pass.id, action: "checkin", benefitId: null, scannerId: "puerta", scannedAt: new Date().toISOString() };
  assert.deepEqual(await processScanItems(repo, datos.event, GATE_STATION, [item], red.chain), [{ clientId: "publico", status: "rejected", txHash: null, error: "lectura sin credencial verificada" }]);
  assert.deepEqual(await filas(datos.event), []);
  assert.deepEqual(red.llamadas, []);
  item.qr = await qrImpreso(datos.event.id, datos.pass.id);
  for (let i = 0; i < 2; i++) assert.deepEqual(await processScanItems(repo, datos.event, GATE_STATION, [item], red.chain), [{ clientId: "publico", status: "synced", txHash: "tx-1", error: null }]);
  assert.equal((await filas(datos.event)).length, 1);
  assert.equal(red.llamadas.length, 1);
});
