import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { findEventQrKeys, getEventPublicKey, getEventQrKeys } = await import("../src/server/qr-keys.ts");
const { borrarPase } = await import("../src/server/retencion/borrar.ts");
const { parseGuests, previewGuests, prepareImport } = await import("../src/server/kit/importar.ts");
const db = getDb();
const repo = getRepo();
const borrar = (id, etapa = "solicitud") => db.transaction(tx => borrarPase(tx, id, etapa, "2027-01-01T00:00:00Z"));
/** Gmail entrega igual con puntos, con etiqueta o como googlemail. Se arman por partes: no son de nadie. */
const gmail = (usuario, dominio = "gmail.com") => [usuario, dominio].join("@");
const lista = (email) => parseGuests(`nombre,correo\nEjemplo,${email}`);
const importar = ({ event, ticket }, parsed) => prepareImport(repo, event, parsed, {
  statuses: ["approved"], mapping: {}, defaultTypeId: ticket.id,
});

test("la misma lista después de borrar no repone la persona, el pase ni su almuerzo", async () => {
  const a = await eventoDePrueba(repo);
  const { person, pass } = await paseDePrueba(repo, a, { email: gmail("lista.prueba+evento", "googlemail.com") });
  const csv = lista(gmail("LISTAPRUEBA"));
  const beneficios = await repo.listPassBenefits(pass.id);
  assert.equal(beneficios.length, 1);
  await borrar(pass.id);
  await borrar(pass.id);
  const vista = await previewGuests(repo, a.event, csv);
  assert.deepEqual(vista.buckets.approved, { valid: 0, invalidEmail: 0, duplicatesInFile: 0, alreadyHere: 1, resumable: 0, sameNameOtherEmail: 0 });
  assert.deepEqual(vista.tickets, []);
  for (let i = 0; i < 2; i++) {
    const { run, summary } = await importar(a, csv);
    assert.equal(summary.created, 0);
    assert.equal(summary.resumed, 0);
    assert.equal(summary.duplicates, 1);
    assert.equal(summary.alreadyHere, 1);
    assert.deepEqual(await repo.listPassesByImportRun(run.id), []);
    assert.equal(await repo.getPersonByEmail(person.email), null);
    assert.deepEqual(await repo.listPasses(a.event.id), [pass]);
    assert.deepEqual(await repo.listPassBenefits(pass.id), beneficios);
  }
  const b = await eventoDePrueba(repo);
  assert.equal((await importar(b, csv)).summary.created, 1);
  const otro = await repo.listPasses(b.event.id);
  const mezcla = parseGuests(`nombre,correo\nEjemplo,${gmail("listaprueba")}\nOtra,otra@example.com`);
  const { summary } = await importar(a, mezcla);
  assert.equal(summary.created, 1);
  assert.equal(summary.alreadyHere, 1);
  assert.deepEqual(await repo.listPasses(b.event.id), otro);
});

test("una vista previa vieja no permite retomar un pase borrado de una persona compartida", async () => {
  const a = await eventoDePrueba(repo);
  const b = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, b, { email: "compartida@example.com" });
  const antes = await repo.getPassView(pass.id);
  const csv = lista("compartida@example.com");
  const { run } = await importar(a, csv);
  const [pendiente] = await repo.listPassesByImportRun(run.id);
  assert.equal((await previewGuests(repo, a.event, csv)).buckets.approved.resumable, 1);
  await borrar(pendiente.id, "datos");
  const { summary } = await importar(a, csv);
  assert.equal(summary.created, 0);
  assert.equal(summary.alreadyHere, 1);
  assert.equal((await repo.getPass(pendiente.id)).importRunId, run.id);
  assert.equal((await repo.listPasses(a.event.id)).length, 1);
  assert.deepEqual(await repo.getPassView(pass.id), antes);
});

test("si revierte el borrado se puede retomar el pase; borrar solo dieta tampoco lo bloquea", async () => {
  const a = await eventoDePrueba(repo);
  const csv = lista("pendiente@example.com");
  const { run } = await importar(a, csv);
  const [pass] = await repo.listPassesByImportRun(run.id);
  await assert.rejects(db.transaction(async tx => {
    await borrarPase(tx, pass.id, "solicitud", "2027-01-01T00:00:00Z");
    throw new Error("interrupción");
  }), /interrupción/);
  await borrar(pass.id, "dieta");
  assert.equal((await previewGuests(repo, a.event, csv)).buckets.approved.resumable, 1);
  assert.equal((await importar(a, csv)).summary.resumed, 1);
});

test("las llaves se crean en la transacción y siguen siendo las mismas para el lector habitual", async () => {
  const { event } = await eventoDePrueba(repo);
  assert.ok(!(await findEventQrKeys(event.id)));
  await assert.rejects(db.transaction(async tx => {
    const fresh = await getEventQrKeys(event.id, tx);
    assert.deepEqual((await findEventQrKeys(event.id, tx)).publicKey, fresh.publicKey);
    throw new Error("interrupción");
  }), /interrupción/);
  assert.ok(!(await findEventQrKeys(event.id)));
  const publica = await getEventPublicKey(event.id);
  assert.deepEqual((await getEventQrKeys(event.id)).publicKey, publica);
  assert.deepEqual((await findEventQrKeys(event.id)).publicKey, publica);
});

test("una restauración sin llaves no permite borrar ni importar con marcas anteriores", async () => {
  const a = await eventoDePrueba(repo);
  const old = await paseDePrueba(repo, a);
  const next = await paseDePrueba(repo, a);
  await borrar(old.pass.id);
  await db.run("DELETE FROM event_qr_keys WHERE event_id = ?", [a.event.id]);
  await assert.rejects(getEventPublicKey(a.event.id), { message: "Faltan las llaves del evento" });
  await assert.rejects(previewGuests(repo, a.event, lista(old.person.email)), /Faltan las llaves/);
  await assert.rejects(borrar(next.pass.id), /Faltan las llaves/);
  assert.equal(await findEventQrKeys(a.event.id), null);
  assert.equal((await repo.getPersonById(next.person.id)).email, next.person.email);
  await assert.rejects(importar(a, lista(old.person.email)), /Faltan las llaves/);
});

test("desde la 046 anterior, actualizar conserva los pases y habilita la protección de listas", async () => {
  const a = await eventoDePrueba(repo);
  const p = await paseDePrueba(repo, a);
  const dir = new URL("../src/server/migrations" + (db.dialect === "sqlite" ? "" : "-pg") + "/", import.meta.url);
  await db.exec("DROP TABLE IF EXISTS retention_list_tags");
  for (const file of readdirSync(dir).filter(f => f.startsWith("047-") && f.endsWith(".sql"))) {
    await db.exec(readFileSync(new URL(file, dir), "utf8"));
  }
  const csv = lista(p.person.email);
  assert.equal((await previewGuests(repo, a.event, csv)).buckets.approved.alreadyHere, 1);
  await borrar(p.pass.id);
  assert.equal((await importar(a, csv)).summary.alreadyHere, 1);
  assert.equal((await repo.listPasses(a.event.id)).length, 1);
});

test("una lista con tipo inválido no guarda las filas anteriores", async () => {
  const { event, ticket } = await eventoDePrueba(repo);
  const csv = parseGuests("Name,Email,Ticket\nOne,one@example.com,Normal\nTwo,two@example.com,VIP");
  await assert.rejects(prepareImport(repo, event, csv, {
    statuses: ["approved"], defaultTypeId: ticket.id, mapping: { vip: "missing" },
  }), { code: "bad_type", message: "No se puede importar: bad_type" });
  assert.deepEqual(await repo.listPasses(event.id), []);
  assert.equal(await repo.getPersonByEmail("one@example.com"), null);
});

test("sin llaves no deja una importación vacía", async () => {
  const a = await eventoDePrueba(repo);
  const { person, pass } = await paseDePrueba(repo, a);
  await borrar(pass.id);
  await db.run("DELETE FROM event_qr_keys WHERE event_id=?", [a.event.id]);
  const runs = () => db.all("SELECT * FROM import_runs WHERE event_id=?", [a.event.id]);
  const before = await runs();
  await assert.rejects(importar(a, lista(person.email)), { message: "Faltan las llaves del evento" });
  assert.deepEqual(await runs(), before);
});
