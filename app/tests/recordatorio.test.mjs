import assert from "node:assert/strict";
import { test } from "node:test";
import { dibujar } from "./lib/dibujar.mjs";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { confirmRecipient } = await import("../src/server/mailer.ts");
const { PanelCliente } = await import("../src/components/panel/PanelCliente.tsx");
const { getPanelState, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { POST } = await import("../src/app/api/admin/[slug]/recordatorio/route.ts");

test("sin servicio real de correo no se ofrece reenviar, tampoco con configuración incompleta", async () => {
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  await paseDePrueba(repo, datos);
  const props = { slug: datos.event.slug, initial: await getPanelState(datos.event, repo) };
  const correo = await import("../src/server/mailer.ts");
  for (const lang of ["es", "en"]) {
    const boton = /Reenviar enlaces|Resend links/;
    assert.doesNotMatch(dibujar(PanelCliente, props, lang), boton);
    for (const mailer of [new correo.DevMailer(), new correo.ResendMailer("", "rumbo@example.org"), new correo.ResendMailer("re_test", "")]) {
      const canSendMail = correo.canSendMail(mailer);
      assert.equal(canSendMail, false);
      assert.doesNotMatch(dibujar(PanelCliente, { ...props, canSendMail }, lang), boton);
    }
    assert.equal(correo.canSendMail(new correo.ResendMailer("re_test", "rumbo@example.org")), true);
  }
});

test("solo el panel del evento y desde el propio sitio; la muestra no corta la tanda ni gasta cupo", async () => {
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const { slug, id } = datos.event;
  for (const email of ["uno@example.com", "dos@example.org", "tres@example.com"]) await paseDePrueba(repo, datos, { email });
  const initial = await getPanelState(datos.event, repo);
  assert.match(dibujar(PanelCliente, { slug, initial, canSendMail: true }, "es"), /Reenviar enlaces a quienes no entraron/);
  assert.match(dibujar(PanelCliente, { slug, initial, canSendMail: true }, "en"), /Resend links to people who haven’t checked in/);
  const clave = await getOrCreateOrganizerKey(id);
  const otra = await getOrCreateOrganizerKey((await eventoDePrueba(repo)).event.id);
  const enviados = [];
  globalThis.fetch = async (_, init) => {
    enviados.push(JSON.parse(init.body));
    return Response.json({ id: "ok" });
  };
  process.env.RUMBO_MAILER = "resend";
  process.env.RESEND_FROM = "rumbo@example.org";
  process.env.RESEND_API_KEY = "re_synthetic";
  async function pedir(k, status, origin = "http://localhost") {
    const request = await pedido(`http://localhost/api/admin/${slug}/recordatorio?k=${k}&lang=en`, { headers: { origin } });
    const res = await POST(request, { params: Promise.resolve({ slug }) });
    assert.equal(res.status, status);
    assert.equal(res.headers.get("cache-control"), "no-store");
    return res.json();
  }
  await pedir(clave, 403, "https://otro.test");
  await pedir(otra, 401);
  await pedir("", 401);
  assert.equal(enviados.length, 0);
  assert.ok(!await getDb().one("SELECT 1 FROM mail_daily"));
  assert.ok(!await getDb().one("SELECT 1 FROM mail_recipients"));
  const esperado = { eligible: 3, sent: 0, skipped: 0, held: 3, failed: 0, remaining: 0, notConfigured: 0 };
  assert.deepEqual(await pedir(clave, 200), esperado);
  assert.deepEqual(await pedir(clave, 200), esperado);
  assert.deepEqual(enviados.map(m => m.to), ["dos@example.org"]);
  assert.doesNotMatch(JSON.stringify(enviados[0]), /Evento de prueba/);
  assert.match(enviados[0].text, /confirmar\?lang=en#/);
  assert.equal((await getDb().one("SELECT attempts FROM mail_daily WHERE bucket = ?", [`event:${id}`])).attempts, 1);
  assert.ok(await confirmRecipient(enviados[0].text.split("#").at(-1)));
  assert.deepEqual(await pedir(clave, 200), { ...esperado, held: 2, sent: 1 });
  assert.deepEqual(await pedir(clave, 200), { ...esperado, held: 2, skipped: 1 });
  assert.equal(enviados.length, 2);
  assert.match(enviados[1].text, /Evento de prueba/);
  assert.match(enviados[1].text, /\/p\//);
  assert.ok(!("eventName" in enviados[1]));
});
