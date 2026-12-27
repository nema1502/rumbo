import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
import { buildCertificadoTex } from "../scripts/lib/certificado-pdf.mjs";
import { CREDENTIAL_KINDS } from "../src/lib/credential-kinds.ts";

entornoDePrueba();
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
