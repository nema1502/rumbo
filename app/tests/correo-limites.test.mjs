import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const correo = await import("../src/server/mailer.ts");
const { buildPassEmail } = await import("../src/server/evento/correo.ts");
const { buildImportedEmail } = await import("../src/server/kit/correo.ts");

function fake() {
  const mails = [];
  const fakeFetch = async (_url, { body }) => {
    mails.push(JSON.parse(body));
    return Response.json({ id: String(mails.length), outcome: "sent" });
  };
  const mailer = { send: async mail => (await fakeFetch("https://mail.invalid", { method: "POST", body: JSON.stringify(mail) })).json() };
  const send = (event, to) => correo.sendGuarded({ to, subject: "Entrada", text: "/p/secreto", html: "secreto" }, event, "sin-pase", "en", mailer);
  return { mails, send };
}

test("diez eventos simultáneos: una sola confirmación, sin pase; después tres envíos en total por día", async () => {
  const { mails, send } = fake();
  const ten = () => Promise.all(Array.from({ length: 10 }, (_, i) => send(`evento${i}`, `A.na+${i}@gmail.com`)));
  await ten();
  assert.equal(mails.length, 1);
  assert.doesNotMatch(JSON.stringify(mails), /secreto|Entrada/);
  const token = mails[0].text.match(/\/confirmar\?lang=en#([\w-]+)/)[1];
  const api = await import("../src/app/api/confirmar/route.ts");
  assert.equal(api.GET, undefined);
  const confirm = async (origin, value = token) => (await api.POST(await pedido("http://localhost/api/confirmar", { headers: { origin }, body: { token: value } }))).status;
  assert.equal(await confirm("https://otro.example"), 403);
  assert.equal(await confirm("http://localhost", "x"), 400);
  await ten();
  assert.equal(mails.length, 1);
  assert.deepEqual((await Promise.all([confirm("http://localhost"), confirm("http://localhost")])).sort(), [200, 400]);
  await ten();
  assert.equal(mails.length, 3);
  assert.equal(mails[1].text, "/p/secreto");
});

test("cien intentos por evento y día, incluso con entregas simultáneas", async () => {
  const { mails, send } = fake();
  await Promise.all(Array.from({ length: 110 }, (_, i) => send("lleno", `${i}@example.org`)));
  assert.equal(mails.length, 100);
  const blocked = Array.from({ length: 110 }, (_, i) => `${i}@example.org`).find(to => !mails.some(mail => mail.to === to));
  await send("otro", blocked);
  assert.equal(mails.length, 101);
});

test("persona, evento y lugar no inyectan controles en las dos plantillas", () => {
  for (const build of [buildPassEmail, buildImportedEmail]) {
    const event = { name: "Expo\r\nBcc:", place: "La\u2028Paz", venue: "Uni\u0085versidad", startsAt: new Date().toISOString(), timezone: "UTC" };
    const mail = build({ event, person: { name: "A\u0001na", email: "ana@example.org" }, ticketType: { priceUsdc: 0, credentialKind: "attendee" }, lang: "es", url: "https://example.org/p/a" });
    assert.doesNotMatch(mail.subject, /[\p{Cc}\p{Zl}]/u);
    for (const body of [mail.text, mail.html]) assert.doesNotMatch(body, /\r|\nBcc:|\u0001|\u0085|\u2028/);
  }
});
