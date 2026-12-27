// El informe que se le pasa a quien auspicia: un enlace sin clave, que quien organiza da y corta, y que no abre nada más.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { NextRequest } = await import("next/server");
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateOrganizerKey, headlineBenefit } = await import("../src/server/panel.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { eventOfReport, reportPath, reportToken, shareReport, stopSharingReport } = await import("../src/server/informe/compartido.ts");
const { POST } = await import("../src/app/api/admin/[slug]/informe/route.ts");
const repo = getRepo();

async function setup(name) {
  const event = await createEventFromTemplate(repo, { name, template: "meetup", lang: "es", startsAtLocal: "2027-02-01T09:00", place: "Sucre", organizerName: "GDG" });
  const key = await getOrCreateOrganizerKey(event.id);
  const pedir = async (body, { k = key, headers = {} } = {}) => {
    const res = await POST(new NextRequest(`http://localhost/api/admin/${event.slug}/informe?k=${k}`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }), { params: Promise.resolve({ slug: event.slug }) });
    return { status: res.status, body: await res.json() };
  };
  return { event, pedir };
}

test("nadie abre el informe hasta que quien organiza hace el enlace, y pedirlo dos veces da el mismo", async () => {
  const { event, pedir } = await setup("Informe uno");
  assert.equal(await reportToken(event.id), null);
  const { status, body } = await pedir({ action: "share" });
  assert.equal(status, 200);
  assert.match(body.path, /^\/informe\/[A-Za-z0-9_-]{22}$/);
  assert.equal((await pedir({ action: "share" })).body.path, body.path, "el enlace que ya se mandó sigue abriendo");
  const token = await reportToken(event.id);
  assert.equal(reportPath(token), body.path);
  assert.equal((await eventOfReport(token)).id, event.id);
});

test("el informe abre con el almuerzo si alguien lo tiene; si no, con lo que más gente tiene", () => {
  const fila = (kind, granted) => ({ kind, granted });
  const [almuerzo, polera, premio] = [fila("lunch", 0), fila("merch", 9), fila("prize", 1)];
  assert.equal(headlineBenefit([almuerzo, premio, polera]), polera);
  const servido = fila("lunch", 2);
  assert.equal(headlineBenefit([premio, polera, servido]), servido);
  assert.equal(headlineBenefit([almuerzo]), almuerzo, "con todo en cero, el primero");
  assert.equal(headlineBenefit([]), null);
});

test("cortarlo lo cierra, y el próximo es otro enlace", async () => {
  const { event, pedir } = await setup("Informe dos");
  await pedir({ action: "share" });
  const viejo = await reportToken(event.id);
  assert.deepEqual(await pedir({ action: "stop" }), { status: 200, body: { path: null } });
  assert.equal(await eventOfReport(viejo), null);
  assert.notEqual(await shareReport(event.id), viejo);
  assert.equal(await eventOfReport(viejo), null, "el que se cortó no revive");
  await stopSharingReport(event.id);
  await stopSharingReport(event.id);
  assert.equal(await reportToken(event.id), null);
});

test("sin el panel no se comparte: ni con otra clave, ni desde otro sitio, ni con un pedido mal armado", async () => {
  const { event, pedir } = await setup("Informe tres");
  assert.equal((await pedir({ action: "share" }, { k: "incorrecta" })).status, 401);
  assert.equal((await pedir({ action: "share" }, { headers: { origin: "https://otro.example.com" } })).status, 403);
  for (const malo of ["", "null", "[]", "{}", '{"action":"otra"}', "no es json"]) assert.equal((await pedir(malo)).status, 400, malo);
  assert.equal(await reportToken(event.id), null);
});

test("el enlace de un evento no abre otro, y lo que no es un enlace no abre nada", async () => {
  const uno = await setup("Informe cuatro"), otro = await setup("Informe cinco");
  const token = await shareReport(uno.event.id);
  await shareReport(otro.event.id);
  assert.equal((await eventOfReport(token)).id, uno.event.id);
  for (const nada of [undefined, null, "", "corto", `${token}x`, uno.event.slug, uno.event.id, "a".repeat(22), ["x"]]) assert.equal(await eventOfReport(nada), null, String(nada));
});
