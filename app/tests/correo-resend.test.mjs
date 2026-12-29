import assert from "node:assert/strict";
import { test } from "node:test";
import { capturarConsola, entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getMailer, ResendMailer, sendGuarded } = await import("../src/server/mailer.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { buildPassEmail } = await import("../src/server/evento/correo.ts");
const { buildImportedEmail } = await import("../src/server/kit/correo.ts");
for (const [lang, advice] of [
  ["es", "Antes de salir, guardá tu credencial en la pantalla de inicio."],
  ["en", "Before you head out, add your pass to your home screen."],
]) test(`${lang}: el correo de inscripción y el de lista aconsejan guardar la credencial antes de salir`, () => {
  const event = { name: "Expo", startsAt: new Date().toISOString(), timezone: "UTC", place: "Sala" };
  for (const build of [buildPassEmail, buildImportedEmail]) {
    const mail = build({ event, person: { name: "Ana", email: "ana@example.org" }, ticketType: { priceUsdc: 0, credentialKind: "attendee" }, lang, url: "/p/privado" });
    for (const body of [mail.text, mail.html]) assert.ok(body.includes(advice));
  }
});

const from = "rumbo@example.org";
/** Una dirección que no es de nadie, armada por partes. */
const en = (dominio, usuario = "a") => [usuario, dominio].join("@");
const key = "re_synthetic";
const mail = { to: "ana@example.org", subject: "Entrada", text: "privado", html: "<p>privado</p>" };
const resend = new ResendMailer(key, from);
const llamadas = [];
globalThis.fetch = async (url, init) => {
  llamadas.push({ url, init });
  return Response.json({ id: "aceptado" });
};

test("sin selección explícita o con configuración incompleta no toca proveedor, ficha ni cupos", async () => {
  process.env.RESEND_API_KEY = key;
  process.env.RESEND_FROM = from;
  assert.notEqual(getMailer().kind, "resend");
  process.env.RUMBO_MAILER = "resend";
  for (const [clave, origen] of [["", from], ["   ", from], ["re_x\ny", from], [key, ""], [key, "no"], [key, `x@example.net,${from}`], [key, en("..org")]]) {
    process.env.RESEND_API_KEY = clave;
    process.env.RESEND_FROM = origen;
    assert.equal(await sendGuarded(mail, "inactivo", "p", "es", getMailer()), "not_configured");
  }
  assert.equal(await sendGuarded({ ...mail, to: "a@EXAMPLE.Com" }, "demo", "p", "es", resend), "blocked");
  assert.equal(await sendGuarded({ ...mail, to: "a@ｅxample.com" }, "demo", "p", "es", resend), "blocked");
  assert.equal(llamadas.length, 0);
  for (const table of ["mail_daily", "mail_recipients"]) assert.ok(!await getDb().one(`SELECT 1 FROM ${table}`));
});

const rechazados = ["a@example.com(comment)", en("x..test"), en("-x.test"), en("x-.test"), "a@example.com.", "x..z@example.org", "a@example.com,b@example.org", "a@example.org\r\nBcc: b@example.net", "a@EXAMPLE.com", "Ana <a@example.org>"];

test("sin destinatario único y válido no hay ficha, cupos ni llamadas", async () => {
  const antes = llamadas.length;
  const resultados = [];
  for (const to of rechazados) resultados.push(await sendGuarded({ ...mail, to }, "malformado", "p", "es", resend));
  assert.equal(llamadas.length, antes);
  for (const table of ["mail_daily", "mail_recipients"]) assert.ok(!await getDb().one(`SELECT 1 FROM ${table}`));
  assert.deepEqual(resultados, rechazados.map(() => "blocked"));
});

test("Resend directo también rechaza listas, controles, comentarios y dominios inválidos", async () => {
  const antes = llamadas.length;
  const resultados = [];
  for (const to of rechazados) resultados.push((await resend.send({ ...mail, to })).outcome);
  assert.equal(llamadas.length, antes);
  assert.deepEqual(resultados, rechazados.map(() => "not_configured"));
});

test("Resend acepta apóstrofo, puntos, etiqueta y subdominio válido", async () => {
  const to = en("sub-1.example.com", "a.o'neil+registro");
  assert.equal(await sendGuarded({ ...mail, to }, "alias", "p", "es", resend), "confirmation");
  assert.equal(JSON.parse(llamadas.at(-1).init.body).to, to);
});

test("200: solo campos públicos y una dirección; no sigue redirecciones", async () => {
  process.env.RESEND_API_KEY = key;
  process.env.RESEND_FROM = from;
  process.env.RUMBO_MAILER = "resend";
  assert.deepEqual(await getMailer().send({ ...mail, eventName: "interno", bcc: "x@example.org" }), { outcome: "sent", id: "aceptado" });
  const { url, init } = llamadas.at(-1);
  assert.equal(url, "https://api.resend.com/emails");
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "error");
  assert.equal(new Headers(init.headers).get("authorization"), `Bearer ${key}`);
  assert.deepEqual(JSON.parse(init.body), { from, ...mail });
});

for (const status of [429, 500, "timeout"]) test(`${status}: error sin datos ni respuesta del proveedor`, async t => {
  const detalle = `${key} ${mail.to} ${mail.text}`;
  if (status === "timeout") t.mock.method(AbortSignal, "timeout", ms => {
    assert.ok(ms > 0 && ms <= 5000);
    return AbortSignal.abort(new Error(detalle));
  });
  const fetch = t.mock.method(globalThis, "fetch", async (_, { signal }) => {
    if (status === "timeout") {
      if (!signal?.aborted) return Response.json({ id: "sin-limite" });
      signal.throwIfAborted();
    }
    return Response.json({ message: detalle }, { status });
  });
  const { lineas } = await capturarConsola(() => assert.rejects(resend.send(mail), { message: "Resend: envío fallido" }));
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(lineas, []);
});

for (const [lang, build] of [["es", buildPassEmail], ["en", buildImportedEmail]]) test(`${lang}: solo el enlace personal nombra el evento, sin controles; la confirmación no lo nombra`, async () => {
  const event = { name: "Expo\r\nSur\u202e", startsAt: new Date().toISOString(), timezone: "UTC", place: "Sala" };
  const mensaje = build({ event, person: { name: "Ana", email: `${lang}@sub.example.com` }, ticketType: { priceUsdc: 0, credentialKind: "attendee" }, lang, url: "/p/privado" });
  assert.equal(await sendGuarded(mensaje, lang, "p", lang, resend), "confirmation");
  const body = JSON.parse(llamadas.at(-1).init.body);
  assert.match(mensaje.subject, /ExpoSur/);
  assert.doesNotMatch(mensaje.subject, /\r|\n|\u202e/);
  assert.doesNotMatch(`${body.subject} ${body.text.split("#")[0]}`, /Expo|Sur|Sala/);
  assert.doesNotMatch(body.text, /pantalla de inicio|home screen/i);
  assert.doesNotMatch(body.text, /\r|\u202e|privado/);
  assert.deepEqual(Object.keys(body).sort(), ["from", "subject", "text", "to"]);
});
