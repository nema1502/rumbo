import assert from "node:assert/strict";
import { chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
import { buildCertificadoTex } from "../scripts/lib/certificado-pdf.mjs";
import { CREDENTIAL_KINDS } from "../src/lib/credential-kinds.ts";

const temp = entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { certificateHref, listCertificateAttendees, verifyAttendance } = await import("../src/server/verificacion.ts");

test("la credencial enlaza solo el certificado de quien entró, con el mismo nombre y rol que el lote privado", async () => {
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const { event } = datos;
  const ticket = await repo.createTicketType({ eventId: event.id, name: "Equipo", credentialKind: "judge" });
  const { pass, person } = await paseDePrueba(repo, { event, ticket }, { name: "Valentina Prueba", email: "jurado@example.com" });
  await paseDePrueba(repo, datos);
  assert.equal(await certificateHref(pass), null);
  const entered = await repo.updatePass(pass.id, { status: "checked_in" });
  const attendees = await listCertificateAttendees(event, repo);
  assert.equal(attendees.length, 1);
  const [a] = attendees;
  assert.deepEqual([a.passId, a.name, a.email, a.role], [pass.id, person.name, person.email, "judge"]);
  assert.equal(await certificateHref(entered), `/v/${pass.id}?c=${a.code}&certificado=1`);
  const verified = await verifyAttendance(pass.id, a.code, repo);
  assert.deepEqual([verified.checkedIn, verified.name, verified.role], [true, a.name, a.role]);
  assert.ok(!JSON.stringify(verified).includes(a.email));
});

test("el PDF distingue los siete tipos en ambos idiomas y no imprime el correo", () => {
  const event = { name: "Evento", community: "Comunidad", startsAt: "2026-11-22T09:00:00Z", place: "La Paz" };
  for (const lang of ["es", "en"]) {
    const lines = new Set();
    for (const role of CREDENTIAL_KINDS) {
      const attendee = { name: "Ana", email: "ana@example.com", passId: "ABCDEFGH", role };
      const tex = String(buildCertificadoTex({ event, attendee, lang, url: "http://localhost/v/ABCDEFGH?c=ABCDEFGHIJKLMNOP" }));
      assert.ok(!tex.includes(attendee.email));
      lines.add(tex.match(/\\rumboset\{cert\.rol\}\{([^}]+)\}/)[1]);
    }
    assert.equal(lines.size, CREDENTIAL_KINDS.length);
  }
});

test("el índice privado conserva el archivo de cada correo, escapa fórmulas y admite ejemplos sin correo", async () => {
  const { certificateIndex } = await import("../scripts/lib/certificados-indice.mjs");
  const attendees = [{ passId: "A", name: "Ana, Paz", email: "+ana@example.com" }, { passId: "B", name: "Beto" }];
  assert.equal(certificateIndex(attendees, ["a.pdf", "b.pdf"], "es"), `\uFEFFpase,nombre,correo,archivo\r\nA,"Ana, Paz",'+ana@example.com,a.pdf\r\nB,Beto,,b.pdf\r\n`);
  assert.match(certificateIndex([], [], "en"), /pass,name,email,file/);
});

test("al dar de baja un pase que entró, ni el lote ni el enlace anterior entregan su certificado", async () => {
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, datos);
  await repo.updatePass(pass.id, { status: "checked_in" });
  const [issued] = await listCertificateAttendees(datos.event, repo);
  assert.equal(await repo.revokePass(datos.event.id, pass.id), true);
  assert.equal(await certificateHref(await repo.getPass(pass.id)), null);
  assert.deepEqual(await verifyAttendance(pass.id, issued.code, repo), { found: false });
  assert.deepEqual(await listCertificateAttendees(datos.event, repo), []);
});

test("regenerar el índice reemplaza archivos legibles y enlaces sin cambiar los permisos de la carpeta", async () => {
  const { writeCertificateIndex } = await import("../scripts/lib/certificados-indice.mjs");
  const dir = join(temp, "salida");
  mkdirSync(dir);
  chmodSync(dir, 0o755);
  const file = join(dir, "indice-es.csv");
  const other = join(dir, "otro.csv");
  writeFileSync(other, "intacto");
  writeFileSync(file, "anterior");
  chmodSync(file, 0o644);
  for (const link of [false, true]) {
    if (link) {
      unlinkSync(file);
      symlinkSync(other, file);
    }
    writeCertificateIndex(dir, [{ passId: "A", name: "Ana", email: "ana@example.com" }], ["a.pdf"], "es");
    assert.ok(lstatSync(file).isFile());
    assert.equal(lstatSync(file).mode & 0o777, 0o600);
    assert.equal(lstatSync(dir).mode & 0o777, 0o755);
    assert.match(readFileSync(file, "utf8"), /ana@example.com/);
    assert.equal(readFileSync(other, "utf8"), "intacto");
    assert.deepEqual(readdirSync(dir).sort(), ["indice-es.csv", "otro.csv"]);
  }
});
