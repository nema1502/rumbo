import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { certificateHref, listCertificateAttendees, verifyAttendance } = await import("../src/server/verificacion.ts");
const db = getDb();
const repo = getRepo();
const fecha = "2027-01-01T00:00:00.000Z";

async function ejemplo() {
  const datos = await eventoDePrueba(repo);
  const { person, pass } = await paseDePrueba(repo, datos);
  const scan = await repo.recordCheckIn({ clientId: pass.id, eventId: datos.event.id, passId: pass.id, scannerId: "puerta", scannedAt: fecha });
  await repo.markCheckIn(scan.id, { synced: true, txHash: "ab".repeat(32) });
  const entrada = await repo.updatePass(pass.id, { status: "checked_in", contactConsent: true });
  return { event: datos.event, person, entrada };
}

test("sin la 044 se pueden actualizar los datos y emitir y verificar como antes", async (t) => {
  const one = db.one.bind(db);
  t.mock.method(db, "one", async (sql, params) => {
    if (/sqlite_master|to_regclass/.test(sql) && sql.includes("retention_pass")) return null;
    return one(sql, params);
  });
  const { event, person, entrada } = await ejemplo();
  const pase = await repo.updatePass(entrada.id, { diet: "Vegana", contactConsent: true });
  assert.deepEqual([pase.diet, pase.contactConsent], ["Vegana", true]);
  const [pdf] = await listCertificateAttendees(event);
  assert.deepEqual([pdf.name, pdf.email], [person.name, person.email]);
  assert.equal((await verifyAttendance(pase.id, pdf.code)).name, person.name);
});

for (const nombre of [null, "Nombre elegido"]) {
  test(`el permiso de comunidad no identifica en el certificado: ${nombre ?? "anónimo"}`, async () => {
    const { event, person, entrada } = await ejemplo();
    const [pdf] = await listCertificateAttendees(event);
    assert.deepEqual([pdf.name, pdf.email], [person.name, person.email]);
    const verificar = () => verifyAttendance(entrada.id, pdf.code);
    const antes = await verificar();
    assert.ok(antes.checkedIn && antes.txUrl);
    await db.run("INSERT INTO retention_pass (pass_id, erased_at, diet_at, keep_name, certificate_name) VALUES (?, ?, ?, ?, ?)", [entrada.id, fecha, fecha, nombre !== null, nombre]);
    assert.deepEqual(await verificar(), { ...antes, name: nombre ?? "" });
    assert.deepEqual(await listCertificateAttendees(event), [{ ...pdf, name: nombre ?? "", email: "" }]);
    assert.equal(await certificateHref(entrada), `/v/${entrada.id}?c=${pdf.code}&certificado=1`);
  });
}

test("la marca interna no sale como correo en las lecturas ni en el índice de certificados", async () => {
  const { event, person } = await ejemplo();
  await db.run("UPDATE persons SET email = ?, name = '', email_key = NULL WHERE id = ?", [`erased:${randomUUID()}`, person.id]);
  assert.equal((await repo.getPersonById(person.id)).email, "");
  assert.equal((await repo.listPassesWithPerson(event.id))[0].person.email, "");
  assert.equal((await listCertificateAttendees(event))[0].email, "");
});

test("una inscripción iniciada antes del borrado no puede usar la persona ya anónima", async () => {
  const { person } = await ejemplo();
  const { event, ticket } = await eventoDePrueba(repo);
  await db.run("UPDATE persons SET email = ?, name = '', email_key = NULL WHERE id = ?", [`erased:${randomUUID()}`, person.id]);
  const alta = { eventId: event.id, ticketTypeId: ticket.id, personId: person.id };
  await assert.rejects(repo.createPass(alta), /La persona ya fue borrada/);
  assert.deepEqual(await repo.listPasses(event.id), []);
  const nueva = await repo.upsertPerson({ name: person.name, email: person.email });
  assert.notEqual(nueva.id, person.id);
  assert.equal((await repo.createPass({ ...alta, personId: nueva.id })).personId, nueva.id);
});

test("una edición tardía no repone la dieta ni el permiso; los demás cambios siguen disponibles", async () => {
  const { entrada: { id } } = await ejemplo();
  await db.run("INSERT INTO retention_pass (pass_id, diet_at) VALUES (?, ?)", [id, fecha]);
  const semana = await repo.updatePass(id, { diet: "Vegana", contactConsent: false });
  assert.deepEqual([semana.diet, semana.contactConsent, semana.contactConsentAt], [null, false, null]);
  await db.run("UPDATE retention_pass SET erased_at = ? WHERE pass_id = ?", [fecha, id]);
  const tarde = await repo.updatePass(id, { diet: "Vegana", contactConsent: true, checkedInAt: fecha });
  assert.deepEqual([tarde.diet, tarde.contactConsent, tarde.contactConsentAt, tarde.checkedInAt], [null, false, null, fecha]);
});
