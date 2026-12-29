import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { buildEventReportData } = await import("../src/server/informe.ts");
const stands = await import("../src/server/stands.ts");
const { borrarPase } = await import("../src/server/retencion/borrar.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
rumboPass.info = async () => ({ capacity: 0 });
const db = getDb();
const repo = getRepo();
const hoy = "2027-01-01T00:00:00.000Z";
const luego = "2027-04-01T00:00:00.000Z";
const borrar = (id, etapa, fecha = hoy) => db.transaction((tx) => borrarPase(tx, id, etapa, fecha));
const estado = (id) => db.one("SELECT * FROM retention_pass WHERE pass_id = ?", [id]);
const identidad = (id) => db.one("SELECT per.id, name, email, email_key FROM persons per JOIN passes p ON p.person_id = per.id WHERE p.id = ?", [id]);

async function ejemplo(contactConsent = false) {
  const evento = await eventoDePrueba(repo);
  const { person, pass } = await paseDePrueba(repo, evento);
  await repo.updatePass(pass.id, { diet: "Sin gluten", contactConsent });
  return { ...evento, person, id: pass.id };
}

function anonima(fila) {
  assert.equal(fila.name, "");
  assert.match(fila.email, /^erased:[0-9a-f-]{36}$/);
  assert.equal(fila.email_key, null);
}

test("la dieta se borra sola; los datos se borran sin perder cifras ni cambiar el pase al repetir", async () => {
  const { event, person, id } = await ejemplo();
  const stand = await stands.createStand(event, { name: "Mesa" });
  await stands.recordVisit({ standId: stand.id, passId: id });
  await stands.answerConsent(id, stand.id, "granted");
  await stands.saveContactNote(stand.id, id, { rating: 4, note: "Prueba" });
  await stands.setDisplay(id, { alias: "Ejemplo" });
  const visita = async () => ({ ...await db.one("SELECT note, rating, consent FROM stand_visits WHERE pass_id = ?", [id]) });
  const pantalla = () => db.one("SELECT alias, hidden FROM route_display WHERE pass_id = ?", [id]);
  const cifras = async () => {
    const { generatedAt, ...informe } = await buildEventReportData(event);
    return informe;
  };
  const antes = await cifras();
  assert.equal(antes.stands[0].contactsAccepted, 1);
  await borrar(id, "dieta");
  assert.equal((await repo.getPass(id)).diet, null);
  assert.equal((await estado(id)).erased_at, null);
  assert.equal((await identidad(id)).email, person.email);
  assert.equal((await pantalla()).alias, "Ejemplo");
  assert.deepEqual(await visita(), { note: "Prueba", rating: 4, consent: "granted" });
  await borrar(id, "datos", luego);
  const fila = await identidad(id);
  anonima(fila);
  assert.equal(fila.id, person.id);
  assert.equal(await repo.getPersonByEmail(person.email), null);
  assert.equal((await estado(id)).certificate_name, null);
  assert.equal((await estado(id)).diet_at, hoy);
  assert.equal((await estado(id)).erased_at, luego);
  assert.deepEqual(await visita(), { note: null, rating: null, consent: "granted" });
  assert.equal((await pantalla()).alias, null);
  assert.ok((await pantalla()).hidden);
  await borrar(id, "datos", "2027-05-01T00:00:00.000Z");
  assert.deepEqual(await identidad(id), fila);
  assert.equal((await estado(id)).erased_at, luego);
  assert.deepEqual(await cifras(), antes);
});

test("la comunidad conserva contacto hasta la solicitud, no el stand ni los correos pendientes", async () => {
  const { id, person } = await ejemplo(true);
  await repo.linkWallet({ personId: person.id, provider: "pollar", publicKey: "GPRUEBA" });
  const enlace = await repo.getWalletLink(person.id);
  assert.ok(enlace);
  await db.run("INSERT INTO mail_recipients (recipient, token_hash, pass_id) VALUES ('prueba', 'ficha', ?)", [id]);
  await borrar(id, "datos");
  assert.equal((await identidad(id)).email, person.email);
  assert.equal((await repo.getPass(id)).contactConsent, true);
  assert.equal((await estado(id)).erased_at, hoy);
  assert.equal(await db.one("SELECT 1 FROM mail_recipients WHERE recipient = 'prueba'"), null);
  await db.run("UPDATE retention_pass SET requested_at = ? WHERE pass_id = ?", [luego, id]);
  await borrar(id, "solicitud", luego);
  anonima(await identidad(id));
  assert.equal((await repo.getPass(id)).contactConsent, false);
  assert.equal((await repo.getPass(id)).contactConsentAt, null);
  assert.deepEqual(await repo.getWalletLink(person.id), enlace);
  assert.equal((await estado(id)).erased_at, luego, "el pedido, que llegó después del plazo, queda cumplido");
});

test("solicitud anticipada: solo el certificado conserva el nombre elegido; otro evento queda intacto", async () => {
  const { id, person } = await ejemplo(true);
  const otro = await paseDePrueba(repo, await eventoDePrueba(repo), { email: person.email });
  const antes = await repo.getPassView(otro.pass.id);
  await db.run("INSERT INTO retention_pass (pass_id, requested_at, keep_name) VALUES (?, ?, TRUE)", [id, hoy]);
  await borrar(id, "solicitud");
  const fila = await identidad(id);
  anonima(fila);
  assert.notEqual(fila.id, person.id);
  assert.equal((await repo.getPass(id)).diet, null);
  assert.equal((await estado(id)).diet_at, hoy);
  assert.equal((await estado(id)).certificate_name, person.name);
  await borrar(id, "solicitud", luego);
  assert.deepEqual(await identidad(id), fila);
  assert.equal((await estado(id)).certificate_name, person.name);
  assert.deepEqual(await repo.getPassView(otro.pass.id), antes);
});

test("la elección de nombre posterior al plazo se respeta al salir de la comunidad", async () => {
  const { id, person } = await ejemplo(true);
  await borrar(id, "datos");
  assert.equal((await estado(id)).certificate_name, null);
  await db.run("UPDATE retention_pass SET keep_name = TRUE, requested_at = ? WHERE pass_id = ?", [luego, id]);
  await borrar(id, "solicitud", luego);
  anonima(await identidad(id));
  assert.equal((await estado(id)).certificate_name, person.name);
  await borrar(id, "solicitud", luego);
  assert.equal((await estado(id)).certificate_name, person.name);
  assert.equal((await estado(id)).erased_at, luego);
});

test("un nombre enviado tarde no repone la identidad borrada", async () => {
  const { id, person } = await ejemplo();
  await repo.setPersonName(person.id, "Actualizado");
  assert.equal((await identidad(id)).name, "Actualizado");
  await borrar(id, "datos");
  await repo.setPersonName(person.id, "Ya no corresponde");
  anonima(await identidad(id));
});

test("la solicitud retira también el correo encolado después del plazo", async () => {
  const { id } = await ejemplo(true);
  await borrar(id, "datos");
  await db.run("INSERT INTO mail_recipients (recipient, token_hash, pass_id) VALUES ('nuevo', 'nuevo', ?)", [id]);
  await borrar(id, "solicitud", luego);
  assert.equal(await db.one("SELECT 1 FROM mail_recipients WHERE pass_id = ?", [id]), null);
});

test("si falla la transacción del llamador no queda ningún borrado", async () => {
  const { id } = await ejemplo();
  const antes = await repo.getPassView(id);
  await assert.rejects(db.transaction(async (tx) => {
    await borrarPase(tx, id, "datos", hoy);
    throw new Error("interrupción");
  }), /interrupción/);
  assert.deepEqual(await repo.getPassView(id), antes);
  assert.equal(await estado(id), null);
  assert.equal(await db.one("SELECT 1 FROM route_display WHERE pass_id = ?", [id]), null);
});
