import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const correo = await import("../src/server/mailer.ts");
const { buildPassEmail } = await import("../src/server/evento/correo.ts");
const { buildImportedEmail } = await import("../src/server/kit/correo.ts");

for (const dir of ["migrations", "migrations-pg"]) {
  test(`${dir}: cuentas de repuesto conserva la 036 y correo usa la 037`, () => {
    const archivos = readdirSync(new URL(`../src/server/${dir}/`, import.meta.url));
    assert.deepEqual(archivos.filter(nombre => /^03[67]-.*\.sql$/.test(nombre)).sort(), [
      "036-cuentas-de-repuesto.sql",
      "037-correo.sql",
    ]);
  });
}

function fake(now) {
  const mails = [];
  const fakeFetch = async (_url, { body }) => {
    mails.push(JSON.parse(body));
    return Response.json({ id: String(mails.length), outcome: "sent" });
  };
  const mailer = { send: async mail => (await fakeFetch("https://mail.invalid", { method: "POST", body: JSON.stringify(mail) })).json() };
  const send = (event, to) => correo.sendGuarded({ to, subject: "Entrada", text: "/p/secreto", html: "secreto" }, event, "sin-pase", "en", mailer, now);
  return { mails, send, mailer };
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

async function confirmacionPendiente(t) {
  const { emailKey, getRepo } = await import("../src/server/repo.ts");
  const { deliverPass } = await import("../src/server/evento/recordatorio.ts");
  const { POST } = await import("../src/app/api/confirmar/route.ts");
  const repo = getRepo();
  const evento = await eventoDePrueba(repo);
  const { pass, person } = await paseDePrueba(repo, evento);
  const { mails, mailer } = fake();
  const anterior = globalThis.__rumboMailer;
  t.after(() => { globalThis.__rumboMailer = anterior; });
  globalThis.__rumboMailer = mailer;
  const enviar = async () => deliverPass(await repo.getPassView(pass.id), { lang: "es", mailer });
  assert.equal(await enviar(), "confirmation");
  assert.equal(mails.length, 1);
  assert.doesNotMatch(JSON.stringify(mails), /\/p\//);
  const ficha = (n) => mails[n].text.match(/\/confirmar\?lang=es#([\w-]+)/)[1];
  const confirmar = async (n = 0) => POST(await pedido("http://localhost/api/confirmar", { body: { token: ficha(n) } }));
  return { repo, pass, person, emailKey, mails, enviar, confirmar };
}

for (const lang of ["es", "en"]) for (const build of [buildPassEmail, buildImportedEmail]) {
  test(`${build.name} (${lang}): la confirmación no incluye datos del evento ni del pase`, async () => {
    const { mails, mailer } = fake();
    const event = { name: "Ganaste 500 USDC", place: "Sitio falso", startsAt: new Date().toISOString(), timezone: "UTC" };
    const person = { name: "Trampa", email: `${build.name}-${lang}@example.org` };
    const mail = build({ event, person, ticketType: { priceUsdc: 0, credentialKind: "attendee" }, lang, url: "https://example.org/p/secreto" });
    assert.equal(await correo.sendGuarded(mail, "falso", "pase", lang, mailer), "confirmation");
    assert.doesNotMatch(JSON.stringify(mails), /Ganaste|USDC|Sitio falso|Trampa|secreto/);
    assert.match(mails[0].text, new RegExp("/confirmar[?]lang=" + lang + "#"));
  });
}

test("el POST válido devuelve solo el nombre del evento una vez, nunca el enlace ni datos personales", async t => {
  const { confirmar, mails } = await confirmacionPendiente(t);
  const respuesta = await confirmar();
  assert.equal(respuesta.status, 200);
  assert.deepEqual(await respuesta.json(), { eventName: "Evento de prueba" });
  assert.equal(respuesta.headers.get("cache-control"), "no-store");
  const repetida = await confirmar();
  assert.equal(repetida.status, 400);
  assert.equal(await repetida.text(), "");
  assert.equal(mails.length, 2);
});

test("POST confirma la dirección pero no entrega la credencial dada de baja después del pedido", async t => {
  const { repo, pass, mails, confirmar } = await confirmacionPendiente(t);
  assert.equal(await repo.revokePass(pass.eventId, pass.id), true);
  const respuesta = await confirmar();
  assert.equal(respuesta.status, 200);
  assert.equal(await respuesta.text(), "");
  assert.equal(mails.length, 1);
  assert.equal((await confirmar()).status, 400);
});

test("quien confirma cuando ya entró al evento también recibe su enlace: con él almuerza y vota", async t => {
  const { repo, pass, mails, confirmar } = await confirmacionPendiente(t);
  await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: new Date().toISOString() });
  assert.equal((await confirmar()).status, 200);
  assert.match(mails[1].text, new RegExp(`/p/${pass.id}\\?k=`));
});

test("POST confirma la dirección original sin mandar nada a ninguna dirección si cambió la del pase", async t => {
  const { person, emailKey, mails, confirmar } = await confirmacionPendiente(t);
  const nueva = "otra-persona@example.org";
  assert.equal(await getDb().run("UPDATE persons SET email = ?, email_key = ? WHERE id = ?", [nueva, emailKey(nueva), person.id]), 1);
  const respuesta = await confirmar();
  assert.equal(respuesta.status, 200);
  assert.equal(await respuesta.text(), "");
  assert.equal(mails.length, 1);
  assert.equal((await confirmar()).status, 400);
});

test("una ficha vencida no entrega nada, y recién entonces se manda otra: quien ignoró la primera no queda afuera para siempre", async t => {
  const { pass, mails, confirmar, enviar } = await confirmacionPendiente(t);
  assert.equal(await enviar(), "blocked", "mientras vale la primera no sale otra");
  assert.equal(await getDb().run("UPDATE mail_recipients SET expires_at = ? WHERE pass_id = ?", [new Date(0).toISOString(), pass.id]), 1);
  assert.equal((await confirmar()).status, 400);
  assert.equal(mails.length, 1);
  assert.equal(await enviar(), "confirmation");
  assert.equal(await enviar(), "blocked");
  assert.equal((await confirmar()).status, 400, "la vencida sigue sin valer");
  assert.equal((await confirmar(1)).status, 200);
  assert.equal(mails.length, 3);
  assert.match(mails[2].text, /\/p\//);
});

test("si el envío de la confirmación falla, gasta el intento y la próxima vez sale otra", async () => {
  const { mails, mailer } = fake();
  const enviar = (transporte) => correo.sendGuarded({ to: "corte@example.org", subject: "Entrada", text: "/p/secreto" }, "cortes", "sin-pase", "es", transporte);
  await assert.rejects(enviar({ send: async () => { throw new Error("el proveedor no contesta"); } }), /no contesta/);
  assert.equal(await enviar(mailer), "confirmation");
  assert.equal(await enviar(mailer), "blocked");
  assert.equal(mails.length, 1);
  assert.equal((await getDb().one("SELECT attempts FROM mail_daily WHERE bucket = 'event:cortes'")).attempts, 2);
});

test("cien intentos por evento y día, incluso con entregas simultáneas", async () => {
  const { mails, send } = fake();
  await Promise.all(Array.from({ length: 110 }, (_, i) => send("lleno", `${i}@example.org`)));
  assert.equal(mails.length, 100);
  const blocked = Array.from({ length: 110 }, (_, i) => `${i}@example.org`).find(to => !mails.some(mail => mail.to === to));
  await send("otro", blocked);
  assert.equal(mails.length, 101);
});

// El COMMIT ya terminó, pero la respuesta al remitente se demora hasta el día siguiente.
function demorarReserva(t) {
  const db = getDb();
  const transaction = db.transaction.bind(db);
  const pausa = Promise.withResolvers();
  const lista = Promise.withResolvers();
  t.mock.method(db, "transaction", async fn => {
    const result = await transaction(fn);
    lista.resolve();
    await pausa.promise;
    return result;
  }, { times: 1 });
  return { lista: lista.promise, seguir: pausa.resolve };
}

test("al cruzar medianoche se cobran los dos cupos el día del despacho, sin perder los intentos anteriores", async t => {
  let hora = Date.parse("2030-01-01T23:59:59Z");
  const { mails, send } = fake(() => new Date(hora));
  const enviar = () => send("medianoche", "medianoche@example.org");
  await enviar();
  assert.ok(await correo.confirmRecipient(mails[0].text.split("#")[1]));
  const demora = demorarReserva(t);
  const pendiente = enviar();
  await demora.lista;
  hora += 1000;
  demora.seguir();
  await Promise.all([pendiente, enviar(), enviar(), enviar()]);
  assert.equal(mails.length, 4);
  const filas = await getDb().all("SELECT day_utc, attempts FROM mail_daily WHERE day_utc BETWEEN '2030-01-01' AND '2030-01-02' ORDER BY day_utc, attempts");
  assert.deepEqual(filas.map(r => [r.day_utc, r.attempts]), [
    ["2030-01-01", 1], ["2030-01-01", 1],
    ["2030-01-02", 0], // Una sola marca de entrega, sin gastar otro intento.
    ["2030-01-02", 3], ["2030-01-02", 3],
  ]);
});

test("si el evento se llena el nuevo día, se devuelve también la primera confirmación demorada", async t => {
  let hora = Date.parse("2030-02-01T23:59:59Z");
  const { mails, send } = fake(() => new Date(hora));
  const to = "demora@example.org";
  const demora = demorarReserva(t);
  const pendiente = send("cambio", to);
  await demora.lista;
  hora += 1000;
  await getDb().run("INSERT INTO mail_daily (bucket, day_utc, attempts) VALUES (?, ?, 99)", ["event:cambio", "2030-02-02"]);
  await send("cambio", "ultimo@example.org");
  demora.seguir();
  assert.equal(await pendiente, "blocked");
  assert.equal(mails.length, 1);
  assert.equal(await send("alternativo", to), "confirmation");
  const ayer = await getDb().one("SELECT SUM(attempts) AS total FROM mail_daily WHERE day_utc = '2030-02-01'");
  assert.equal(ayer.total ?? 0, 0);
});

test("persona, evento y lugar no inyectan controles en las dos plantillas", () => {
  for (const build of [buildPassEmail, buildImportedEmail]) {
    const event = { name: "Expo\r\nBcc:", place: "La\u2028Paz", venue: "Uni\u0085versidad", startsAt: new Date().toISOString(), timezone: "UTC" };
    const mail = build({ event, person: { name: "A\u0001na", email: "ana@example.org" }, ticketType: { priceUsdc: 0, credentialKind: "attendee" }, lang: "es", url: "https://example.org/p/a" });
    assert.doesNotMatch(mail.subject, /[\p{Cc}\p{Zl}]/u);
    for (const body of [mail.text, mail.html]) assert.doesNotMatch(body, /\r|\nBcc:|\u0001|\u0085|\u2028/);
  }
});
