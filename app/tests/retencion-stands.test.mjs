import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const stands = await import("../src/server/stands.ts");
const repo = getRepo();

async function visita() {
  const datos = await eventoDePrueba(repo);
  const { event } = datos;
  const { id: standId } = await stands.createStand(event, { name: "Nube" });
  await stands.setRouteGoal(event, { target: 1 });
  const { pass, person } = await paseDePrueba(repo, datos);
  const passId = pass.id;
  await repo.updatePass(passId, { contactConsent: true });
  await stands.recordVisit({ standId, passId });
  await stands.answerConsent(passId, standId, "granted");
  return { event, standId, passId, person };
}

const vencer = (passId) => getDb().run("INSERT INTO retention_pass (pass_id, erased_at) VALUES (?, ?)", [passId, new Date().toISOString()]);

test("el permiso de comunidad no mantiene el contacto en el panel o CSV ni cambia los totales históricos", async () => {
  const { event, standId, passId, person } = await visita();
  const antes = await stands.getEventStandsReport(event);
  assert.equal(antes.stands[0].contactsAccepted, 1);
  assert.ok((await stands.buildContactsCsv(standId, "es")).includes(person.email));
  await vencer(passId);
  const panel = await stands.getStandPanel(standId);
  assert.deepEqual(panel.contacts, []);
  assert.deepEqual(panel.numbers, { visits: 1, accepted: 1, waiting: 0, declined: 0 });
  assert.equal((await stands.buildContactsCsv(standId, "es")).trim().split("\r\n").length, 1);
  const despues = await stands.getEventStandsReport(event);
  assert.deepEqual(despues.stands, antes.stands);
  assert.deepEqual(despues.route, antes.route);
});

test("la visita sigue en el escáner y el ranking sin nombre ni alias", async () => {
  const { event, standId, passId, person } = await visita();
  await stands.setDisplay(passId, { alias: "Luna" });
  const [antes] = await stands.standScanVisits(standId);
  assert.equal(antes.name, person.name);
  await vencer(passId);
  assert.deepEqual(await stands.standScanVisits(standId), [{ ...antes, name: null }]);
  assert.deepEqual(await stands.routeRanking(event.id, 1), [{ rank: 1, label: null, visited: 1, completed: true }]);
});

test("el borrado cierra la ruta, incluso para escrituras con permiso histórico", async () => {
  const { event, standId, passId } = await visita();
  const otro = await stands.createStand(event, { name: "Otro" });
  await vencer(passId);
  await assert.rejects(stands.saveContactNote(standId, passId, { note: "Nueva", rating: 5 }), { code: "no_consent" });
  await assert.rejects(stands.answerConsent(passId, standId, "declined"), { code: "not_found" });
  await assert.rejects(stands.answerConsent(passId, standId, "granted"), { code: "not_found" });
  await assert.rejects(stands.setDisplay(passId, { alias: "Vuelvo" }), { code: "not_found" });
  await assert.rejects(stands.hideFromScreen(event, passId), { code: "not_found" });
  await assert.rejects(stands.recordVisit({ standId: otro.id, passId }), { code: "not_found" });
  assert.equal(await stands.getPassRoute(passId), null);
  assert.equal((await stands.getStandReport(standId)).contactsAccepted, 1);
  assert.equal((await stands.getStandReport(otro.id)).visits, 0);
});

test("borrar solo la dieta no cierra el contacto ni la pantalla", async () => {
  const { event, standId, passId, person } = await visita();
  await getDb().run("INSERT INTO retention_pass (pass_id, diet_at) VALUES (?, ?)", [passId, new Date().toISOString()]);
  await stands.answerConsent(passId, standId, "granted");
  await stands.saveContactNote(standId, passId, { note: "Sigue", rating: 4 });
  await stands.setDisplay(passId, { alias: "Sol" });
  const [contacto] = (await stands.getStandPanel(standId)).contacts;
  assert.deepEqual([contacto.email, contacto.note, contacto.rating], [person.email, "Sigue", 4]);
  assert.equal((await stands.routeRanking(event.id, 1))[0].label, "Sol");
  await stands.hideFromScreen(event, passId);
  assert.equal((await stands.getPassRoute(passId)).display.hidden, true);
});
