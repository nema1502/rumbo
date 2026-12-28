import assert from "node:assert/strict";
import { chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import jsQR from "jsqr";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
import { navegador } from "./lib/navegador-falso.mjs";
import { dibujar } from "./lib/dibujar.mjs";
import { buildCertificadoTex } from "../scripts/lib/certificado-pdf.mjs";
import { CREDENTIAL_KINDS } from "../src/lib/credential-kinds.ts";

const temp = entornoDePrueba();
process.env.NEXT_PUBLIC_BASE_URL = "https://evento.example";
const UNIX = process.platform !== "win32";
const { Certificado } = await import("../src/app/v/Certificado.tsx");
const { default: VerificationPage } = await import("../src/app/v/[passId]/page.tsx");
const { dictionaries, makeT } = await import("../src/i18n/index.ts");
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

/** Lo que lee la cámara de quien apunta al QR del certificado, a cuatro píxeles por cuadradito. */
function readQr(html) {
  const [, size, path] = /viewBox="0 0 (\d+) \1" shape-rendering[^>]*><path d="([^"]+)"/.exec(html);
  const dark = new Set([...path.matchAll(/M(\d+ \d+)h/g)].map(([, square]) => square));
  const side = size * 4;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let i = 0; i < side * side; i++) if (dark.has(`${Math.floor((i % side) / 4)} ${Math.floor(i / side / 4)}`)) pixels.fill(0, i * 4, i * 4 + 3);
  return jsQR(pixels, side, side)?.data;
}

test("el certificado que se abre desde la credencial dice lo mismo que el PDF, y su QR lleva a la verificación", async () => {
  const pdf = JSON.parse(readFileSync("informes/textos.json", "utf8"));
  for (const lang of ["es", "en"]) {
    const texts = Object.entries(dictionaries[lang]).filter(([key]) => key.startsWith("verificacion.certificado."));
    assert.equal(texts.length, 5 + CREDENTIAL_KINDS.length);
    for (const [key, text] of texts) assert.equal(text, pdf[lang][key.replace("verificacion.certificado.", "cert.")], `${key} (${lang})`);
  }

  const datos = await eventoDePrueba(getRepo());
  const { pass, person } = await paseDePrueba(getRepo(), datos, { name: "Valentina Prueba" });
  const href = await certificateHref(await getRepo().updatePass(pass.id, { status: "checked_in" }));
  const query = Object.fromEntries(new URL(href, "https://evento.example").searchParams);
  const open = (searchParams) => navegador().pide(() => VerificationPage({ params: Promise.resolve({ passId: pass.id }), searchParams: Promise.resolve(searchParams) }));
  const page = await open(query);
  assert.equal(page.type, Certificado);
  const html = dibujar(Certificado, { ...page.props, t: makeT("es") });
  for (const text of [person.name, datos.event.name, "asistió a", "Verificá este certificado"]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes(person.email) && !html.includes("·"));
  assert.equal(readQr(html), `https://evento.example/v/${pass.id}?c=${query.c}`);
  // Con otro código, o sin haber entrado, no hay certificado.
  assert.notEqual((await open({ ...query, c: "AAAAAAAAAAAAAAAA" })).type, Certificado);
  await getRepo().updatePass(pass.id, { status: "active" });
  assert.notEqual((await open(query)).type, Certificado);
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
  // Windows no tiene permisos de Unix, y para un enlace pide ser administrador.
  for (const link of UNIX ? [false, true] : [false]) {
    if (link) {
      unlinkSync(file);
      symlinkSync(other, file);
    }
    writeCertificateIndex(dir, [{ passId: "A", name: "Ana", email: "ana@example.com" }], ["a.pdf"], "es");
    assert.ok(lstatSync(file).isFile());
    if (UNIX) assert.deepEqual([file, dir].map((path) => lstatSync(path).mode & 0o777), [0o600, 0o755]);
    assert.match(readFileSync(file, "utf8"), /ana@example.com/);
    assert.equal(readFileSync(other, "utf8"), "intacto");
    assert.deepEqual(readdirSync(dir).sort(), ["indice-es.csv", "otro.csv"]);
  }
});
