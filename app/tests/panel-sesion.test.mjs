// La cookie del panel no lleva la clave del evento: lleva una ficha que vence, abre un solo evento y se cae al cambiar la
// clave. Y en la base de producción la clave va cifrada.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { NextRequest } = await import("next/server");
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { getOrCreateOrganizerKey, rotateOrganizerKey, verifyOrganizerKey } = await import("../src/server/panel.ts");
const { authorizePanelRequest, opensPanel, panelCookieName, panelTicket } = await import("../src/server/panel-sesion.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const entrar = await import("../src/app/api/admin/[slug]/entrar/route.ts");
const salir = await import("../src/app/api/admin/[slug]/salir/route.ts");
const repo = getRepo();
const evento = (name) => createEventFromTemplate(repo, { name, template: "meetup", lang: "es", startsAtLocal: "2027-02-01T09:00", place: "Sucre", organizerName: "GDG" });
const contexto = (slug) => ({ params: Promise.resolve({ slug }) });
const estado = async (slug, valor) => (await authorizePanelRequest(new NextRequest(`http://localhost/api/admin/${slug}`, { headers: { cookie: `${panelCookieName(slug)}=${valor}` } }), slug)).response?.status ?? 200;

for (const [accion, ruta] of [["entrar", entrar], ["salir", salir]]) {
  test(`otro sitio no puede ${accion} por POST ni cambiar la cookie del panel`, async () => {
    const { id, slug } = await evento(`Origen ${accion}`);
    const key = await getOrCreateOrganizerKey(id);
    const res = await ruta.POST(new NextRequest(`http://localhost/api/admin/${slug}/${accion}`, {
      method: "POST",
      headers: { origin: "https://otro.example.com" },
      body: accion === "entrar" ? new URLSearchParams({ k: key }) : undefined,
    }), contexto(slug));
    assert.equal(res.status, 403);
    assert.equal(res.headers.get("set-cookie"), null);
    assert.equal(res.headers.get("location"), null);
    assert.deepEqual(await res.json(), { error: "forbidden" });
  });
}

test("desde el propio sitio el formulario abre el panel y salir borra su cookie", async () => {
  const { id, slug } = await evento("Formulario del panel");
  const origin = "http://localhost";
  const url = `${origin}/api/admin/${slug}`;
  const entrada = await entrar.POST(new NextRequest(`${url}/entrar`, {
    method: "POST", headers: { origin }, body: new URLSearchParams({ k: await getOrCreateOrganizerKey(id) }),
  }), contexto(slug));
  assert.deepEqual([entrada.status, entrada.headers.get("location")], [303, `/admin/${slug}`]);
  const nombre = panelCookieName(slug);
  const ficha = entrada.cookies.get(nombre).value;
  assert.equal(await estado(slug, ficha), 200);
  const salida = await salir.POST(new NextRequest(`${url}/salir`, {
    method: "POST", headers: { origin, cookie: `${nombre}=${ficha}` },
  }), contexto(slug));
  assert.deepEqual([salida.status, salida.headers.get("location")], [303, `/admin/${slug}`]);
  assert.equal(salida.cookies.get(nombre).value, "");
  assert.match(salida.headers.get("set-cookie"), /Max-Age=0/i);
});

test("un navegador que esconde de dónde viene entra igual si dice que es el mismo sitio, y si no lo dice, no", async () => {
  const { id, slug } = await evento("Origen escondido");
  const key = await getOrCreateOrganizerKey(id);
  const pedir = (headers) => entrar.POST(new NextRequest(`http://localhost/api/admin/${slug}/entrar`, { method: "POST", headers: { origin: "null", ...headers }, body: new URLSearchParams({ k: key }) }), contexto(slug));
  assert.equal((await pedir({ "sec-fetch-site": "same-origin" })).status, 303);
  assert.equal((await pedir({ "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await pedir({})).status, 403);
});

test("después de entrar por un enlace externo, la cookie abre el panel y no lleva la clave", async () => {
  const event = await evento("Sesión uno");
  const key = await getOrCreateOrganizerKey(event.id);
  const res = await entrar.GET(new NextRequest(`http://localhost/api/admin/${event.slug}/entrar?k=${key}`, { headers: { "sec-fetch-site": "cross-site" } }), contexto(event.slug));
  assert.deepEqual([res.status, res.headers.get("location")], [303, `/admin/${event.slug}`]);
  const galleta = res.headers.get("set-cookie");
  assert.match(galleta, /HttpOnly/i);
  assert.equal(galleta.includes(key), false);
  const ficha = decodeURIComponent(/=([^;]+)/.exec(galleta)[1]);
  assert.equal(await estado(event.slug, ficha), 200);
  assert.equal(await verifyOrganizerKey(event.id, ficha), false, "la ficha no sirve como clave: no se puede renovar sola ni compartir como enlace");
  const conFicha = await entrar.GET(new NextRequest(`http://localhost/api/admin/${event.slug}/entrar?k=${ficha}`), contexto(event.slug));
  assert.match(conFicha.headers.get("location"), /error=clave/);
  // La clave de siempre, en el enlace que se comparte, sigue abriendo.
  assert.equal(await opensPanel(event.id, key.toLowerCase()), true);
});

test("la ficha vence, vale para un solo evento, no se puede estirar y cambiar la clave la cierra", async () => {
  const [uno, otro] = [await evento("Sesión dos"), await evento("Sesión tres")];
  const key = await getOrCreateOrganizerKey(uno.id);
  const hoy = Date.now(), dia = 24 * 3600_000;
  const ficha = panelTicket(uno.id, key, hoy);
  assert.deepEqual([await opensPanel(uno.id, ficha, hoy + 29 * dia), await opensPanel(uno.id, ficha, hoy + 31 * dia)], [true, false]);
  assert.equal(await opensPanel(otro.id, ficha), false);
  const [vence, sello] = ficha.split(".");
  for (const falsa of [`${Number(vence) + 999_999}.${sello}`, `${vence}.${sello.slice(0, -1)}${sello.endsWith("A") ? "B" : "A"}`, `${vence}.`, `.${sello}`, vence, "", null]) {
    assert.equal(await opensPanel(uno.id, falsa), false, String(falsa));
  }
  assert.equal(await estado(uno.slug, ficha), 200);
  await rotateOrganizerKey(uno.id);
  assert.equal(await estado(uno.slug, ficha), 401);
});

test("con la base cifrada, la clave no se lee en la tabla, y una de antes se cifra la primera vez que se usa", async () => {
  const db = getDb();
  const event = await evento("Sesión cuatro");
  const guardada = async () => (await db.one("SELECT key FROM organizer_keys WHERE event_id = ?", [event.id])).key;
  const key = await getOrCreateOrganizerKey(event.id);
  assert.match(key, /^[A-Z2-7]{24}$/);
  assert.equal(await getOrCreateOrganizerKey(event.id), key);
  assert.equal((await guardada()).includes(key), !db.secrets.encrypted);
  if (!db.secrets.encrypted) return;
  await db.run("UPDATE organizer_keys SET key = ? WHERE event_id = ?", [key, event.id]);
  assert.equal(await verifyOrganizerKey(event.id, key), true, "la de antes sigue abriendo");
  assert.equal((await guardada()).includes(key), false);
  assert.equal(await getOrCreateOrganizerKey(event.id), key);
});
