import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { procesarEvento, registrarPedido } = await import("../src/server/retencion/proceso.ts");
const repo = getRepo(), db = getDb(), dia = 86400000;
const fin = Date.parse("2025-11-18T17:00:00Z");
async function caso(t) {
  const datos = await eventoDePrueba(repo);
  const { event } = datos;
  const { pass, person } = await paseDePrueba(repo, datos);
  await repo.updatePass(pass.id, { diet: "sin leche" });
  await db.run("UPDATE events SET starts_at = ?, ends_at = ? WHERE id = ?", [new Date(fin-dia).toISOString(), new Date(fin).toISOString(), event.id]);
  const enviar = t.mock.fn(async () => true);
  const correr = (dias, simular = false) => procesarEvento(event.id, { ahora: fin + dias * dia, simular, enviar });
  const leer = () => repo.getPass(pass.id);
  t.after(() => { delete process.env.RUMBO_RETENTION; });
  return { event, pass, person, enviar, correr, leer };
}
test("apagado y simulación no escriben ni envían; un aviso fallido no da permiso", async t => {
  const { correr, enviar, leer, event } = await caso(t);
  delete process.env.RUMBO_RETENTION;
  assert.equal((await correr(100)).estado, "apagado");
  assert.equal((await correr(100, true)).datos, 1);
  assert.equal(enviar.mock.callCount(), 0);
  process.env.RUMBO_RETENTION = "enabled";
  enviar.mock.mockImplementation(async () => false);
  assert.equal((await correr(100)).avisoFallido, true);
  assert.equal((await correr(102)).avisoFallido, true);
  assert.equal((await leer()).diet, "sin leche");
  assert.equal(await db.one("SELECT 1 FROM retention_notices WHERE event_id = ?", [event.id]), null);
});
test("si el aviso llega tarde, las 24 horas cuentan desde el envío confirmado, no desde el intento fallido", async t => {
  const { correr, enviar, leer } = await caso(t);
  process.env.RUMBO_RETENTION = "enabled";
  enviar.mock.mockImplementationOnce(async () => false);
  assert.equal((await correr(7)).avisoFallido, true);
  assert.equal((await leer()).diet, "sin leche");

  assert.equal((await correr(9)).avisos, 1);
  assert.equal(enviar.mock.calls[1].arguments[2], new Date(fin + 10 * dia).toISOString());
  assert.equal((await leer()).diet, "sin leche");
  await correr(10 - 1 / dia); // Un milisegundo antes.
  assert.equal((await leer()).diet, "sin leche");
  await correr(10);
  assert.equal((await leer()).diet, null);
  assert.equal(enviar.mock.callCount(), 2);
});
test("siete y noventa días: aviso previo, corte exacto y segunda ejecución inocua", async t => {
  const { correr, enviar, leer, pass } = await caso(t);
  process.env.RUMBO_RETENTION = "enabled";
  await correr(6);
  await correr(6.99);
  assert.equal((await leer()).diet, "sin leche");
  await correr(7);
  assert.equal((await leer()).diet, null);
  const nombre = async () => (await repo.getPersonById((await leer()).personId)).name;
  await correr(89);
  assert.ok(await nombre());
  await correr(90);
  assert.equal(await nombre(), "");
  const registro = () => db.one("SELECT * FROM retention_pass WHERE pass_id = ?", [pass.id]);
  const antes = await registro();
  await correr(92);
  assert.deepEqual(await registro(), antes);
  assert.equal(enviar.mock.callCount(), 2);
});
test("el pedido individual no alcanza al segundo pase y también espera el aviso", async t => {
  const { event, pass, correr, leer } = await caso(t);
  const otro = await paseDePrueba(repo, { event, ticket: (await repo.listTicketTypes(event.id))[0] });
  process.env.RUMBO_RETENTION = "enabled";
  await registrarPedido(event.id, pass.id, "solicitud", fin + dia);
  await correr(2);
  assert.equal((await leer()).diet, "sin leche");
  await correr(3);
  assert.equal((await leer()).diet, null);
  assert.equal((await repo.getPersonById(otro.person.id)).name, otro.person.name);
});

test("puede elegir el nombre al salir de la comunidad después de los 90 días", async t => {
  const { event, pass, person, correr } = await caso(t);
  process.env.RUMBO_RETENTION = "enabled";
  await repo.updatePass(pass.id, { contactConsent: true });
  await correr(89);
  await correr(90);
  const nombre = async () => (await db.one("SELECT certificate_name FROM retention_pass WHERE pass_id = ?", [pass.id])).certificate_name;
  assert.equal(await nombre(), null);
  await registrarPedido(event.id, pass.id, "conservar");
  await registrarPedido(event.id, pass.id, "solicitud", fin + 91 * dia);
  await correr(91);
  await correr(92);
  assert.equal(await nombre(), person.name);
  await registrarPedido(event.id, pass.id, "ocultar");
  assert.equal(await nombre(), null);
  await assert.rejects(registrarPedido(event.id, pass.id, "conservar"), /ya fue borrado/);
});

test("el pedido individual no espera al final del evento y no permite cambiar de pase", async t => {
  const { event, pass, correr, leer } = await caso(t);
  process.env.RUMBO_RETENTION = "enabled";
  await assert.rejects(registrarPedido("otro", pass.id, "solicitud"), /no corresponde/);
  await registrarPedido(event.id, pass.id, "solicitud", fin - 2 * dia);
  assert.equal((await correr(-2)).avisos, 1);
  assert.equal((await correr(-1)).borrados, 1);
  assert.equal((await leer()).diet, null);
});

test("dos ejecuciones comparten aviso, una fecha nueva requiere otro y un fallo revierte todo", async t => {
  const { event, pass, enviar, correr, leer } = await caso(t);
  process.env.RUMBO_RETENTION = "enabled";
  await Promise.all([correr(89), correr(89)]);
  assert.equal(enviar.mock.callCount(), 1);
  await db.run("UPDATE events SET ends_at = ? WHERE id = ?", [new Date(fin + dia).toISOString(), event.id]);
  assert.equal((await correr(91)).borrados, 0);
  assert.equal(enviar.mock.callCount(), 2);
  const transact = db.transaction.bind(db);
  const falla = t.mock.method(db, "transaction", fn => transact(async tx => {
    await fn(tx);
    throw new Error("interrupción");
  }));
  await assert.rejects(correr(92), /interrupción/);
  falla.mock.restore();
  assert.equal((await leer()).diet, "sin leche");
  assert.equal(await db.one("SELECT 1 FROM retention_pass WHERE pass_id = ?", [pass.id]), null);
  assert.equal((await correr(92)).borrados, 1);
  assert.equal(enviar.mock.callCount(), 2);
});

test("la dieta ya avisada vence aunque falle el aviso de datos", async t => {
  const { correr, enviar, leer, person } = await caso(t);
  process.env.RUMBO_RETENTION = "enabled";
  assert.equal((await correr(88)).avisos, 1);
  enviar.mock.mockImplementation(async () => false);
  assert.equal((await correr(89)).borrados, 1);
  assert.equal((await leer()).diet, null);
  assert.equal((await correr(90)).borrados, 0);
  assert.equal((await repo.getPersonById(person.id)).email, person.email);
});

test("una acción desconocida no borra el único nombre conservado", async t => {
  const { event, pass, person, correr } = await caso(t);
  process.env.RUMBO_RETENTION = "enabled";
  await registrarPedido(event.id, pass.id, "conservar");
  await correr(89);
  await correr(90);
  await assert.rejects(registrarPedido(event.id, pass.id, "incorrecta"), /Acción no válida/);
  const fila = await db.one("SELECT certificate_name FROM retention_pass WHERE pass_id = ?", [pass.id]);
  assert.equal(fila.certificate_name, person.name);
});

test("si vencen las dos etapas juntas se cuenta un solo pase", async t => {
  const { correr, leer } = await caso(t);
  process.env.RUMBO_RETENTION = "enabled";
  await correr(88.5);
  await correr(89);
  assert.equal((await correr(90)).borrados, 1);
  assert.equal((await leer()).diet, null);
  assert.equal((await correr(91)).borrados, 0);
});
