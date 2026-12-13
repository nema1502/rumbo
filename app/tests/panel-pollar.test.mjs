// El aviso a Pollar de cada contrato (pollar-politica.ts), visto desde el panel: si Pollar no acepta el contrato de
// un tipo de credencial, publicar sigue igual, pero queda anotado, el panel lo muestra y "Reintentar" vuelve a
// avisar (POST /api/admin/<evento>/pollar, con el mismo acceso que el panel). Sin red: el desplegador y Pollar son
// de mentira.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const pub = await import("../src/server/kit/publicar.ts");
const { getOrCreateOrganizerKey, getPanelState } = await import("../src/server/panel.ts");
const { panelCookieName } = await import("../src/server/panel-sesion.ts");
const { POST: reintentarRuta } = await import("../src/app/api/admin/[slug]/pollar/route.ts");

const repo = getRepo();
const enRuta = (slug) => ({ params: Promise.resolve({ slug }) });
const keyCookie = (slug, key) => ({ cookie: `${panelCookieName(slug)}=${encodeURIComponent(key)}` });

/** Pollar de mentira: acepta o no, y anota a qué contratos se le avisó. */
const pollar = { acepta: true, avisos: [] };
let creados = 0;
const desplegador = {
  deploy: async () => `CFAKE${++creados}`,
  allow: async (contractId) => {
    pollar.avisos.push(contractId);
    return pollar.acepta ? { ok: true, policyId: `p-${contractId}` } : { ok: false, reason: "failed", detail: "HTTP 500" };
  },
};
// El de la ruta (currentProvisioner): el mismo de mentira.
globalThis.__rumboProvisioner = desplegador;

let n = 0;
async function publicado() {
  const event = await createEventFromTemplate(repo, { template: "meetup", lang: "es", name: `Evento Pollar ${++n}`, startsAtLocal: "2026-12-05T19:00", place: "Santa Cruz", organizerName: "La comunidad" });
  const r = await pub.publishEvent(repo, event, desplegador);
  assert.equal(r.ok, true, JSON.stringify(r));
  return repo.getEventById(event.id);
}

test("si Pollar no acepta el contrato, publicar sigue y el panel lista esas credenciales", async () => {
  pollar.acepta = false;
  pollar.avisos.length = 0;
  const event = await publicado();
  assert.equal(event.published, true);
  const tipos = await repo.listTicketTypes(event.id);
  assert.ok(tipos.every((t) => t.contractId), "cada tipo tiene su contrato");
  assert.equal(pollar.avisos.length, tipos.length, "se le avisó de cada contrato");
  assert.ok(tipos.every((t) => t.pollarNotice === "failed"));
  const state = await getPanelState(event, repo);
  assert.deepEqual(state.pollarRejected.map((r) => r.id).sort(), tipos.map((t) => t.id).sort());
  assert.deepEqual(state.pollarRejected.map((r) => r.name).sort(), tipos.map((t) => t.name).sort());
});

test("un aviso que lanza tampoco frena publicar: queda como no aceptado", async () => {
  const original = desplegador.allow;
  desplegador.allow = async () => {
    throw new Error("se cortó");
  };
  try {
    const event = await publicado();
    assert.equal(event.published, true);
    assert.ok((await repo.listTicketTypes(event.id)).every((t) => t.pollarNotice === "failed"));
  } finally {
    desplegador.allow = original;
  }
});

test("con Pollar aceptando, el panel no lista nada", async () => {
  pollar.acepta = true;
  const event = await publicado();
  assert.ok((await repo.listTicketTypes(event.id)).every((t) => t.pollarNotice === "ok"));
  assert.deepEqual((await getPanelState(event, repo)).pollarRejected, []);
});

test("sin la clave de Pollar no hay a quién avisar: no se lista como no aceptado", async () => {
  const original = desplegador.allow;
  desplegador.allow = async () => ({ ok: false, reason: "not_configured", detail: null });
  try {
    const event = await publicado();
    assert.deepEqual((await getPanelState(event, repo)).pollarRejected, []);
  } finally {
    desplegador.allow = original;
  }
});

test("POST /api/admin/<evento>/pollar: sin acceso 401; con la clave reintenta, y lo que Pollar acepta deja de listarse", async () => {
  pollar.acepta = false;
  const event = await publicado();
  const tipos = await repo.listTicketTypes(event.id);
  const url = `http://localhost/api/admin/${event.slug}/pollar`;
  const key = await getOrCreateOrganizerKey(event.id);

  pollar.avisos.length = 0;
  const sin = await reintentarRuta(await pedido(url, {}), enRuta(event.slug));
  assert.equal(sin.status, 401);
  const otraClave = await reintentarRuta(await pedido(url, { headers: keyCookie(event.slug, "no-es-la-clave") }), enRuta(event.slug));
  assert.equal(otraClave.status, 401);
  const ajeno = await reintentarRuta(await pedido(url, { headers: { ...keyCookie(event.slug, key), origin: "https://otro-sitio.example.com" } }), enRuta(event.slug));
  assert.equal(ajeno.status, 403);
  assert.equal(pollar.avisos.length, 0, "nada de eso le avisó a Pollar");

  // Pollar sigue sin aceptar: el reintento avisa de nuevo y la lista queda igual.
  const igual = await reintentarRuta(await pedido(url, { headers: keyCookie(event.slug, key) }), enRuta(event.slug));
  assert.equal(igual.status, 200);
  assert.equal(igual.headers.get("cache-control"), "no-store");
  assert.equal((await igual.json()).state.pollarRejected.length, tipos.length);
  assert.equal(pollar.avisos.length, tipos.length);

  // Ahora acepta: la lista queda vacía.
  pollar.acepta = true;
  const res = await reintentarRuta(await pedido(url, { headers: keyCookie(event.slug, key) }), enRuta(event.slug));
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).state.pollarRejected, []);
  assert.ok((await repo.listTicketTypes(event.id)).every((t) => t.pollarNotice === "ok"));
  assert.deepEqual((await getPanelState(event, repo)).pollarRejected, []);
});

test("si falta la clave al reintentar, el panel conserva los rechazos hasta que Pollar acepte", async () => {
  pollar.acepta = false;
  const event = await publicado();
  const antes = (await getPanelState(event, repo)).pollarRejected;
  assert.ok(antes.length > 0);
  const sinClave = { ...desplegador, allow: async () => ({ ok: false, reason: "not_configured", detail: null }) };
  const pendientes = await pub.retryPollarNotices(repo, event, sinClave);
  assert.deepEqual((await getPanelState(event, repo)).pollarRejected, antes);
  assert.equal(pendientes, antes.length);
});

test("un contrato que cambia (el borrador lo descarta) deja de figurar como no aceptado", async () => {
  pollar.acepta = false;
  const event = await publicado();
  const [tipo] = await repo.listTicketTypes(event.id);
  await repo.updateTicketType(tipo.id, { contractId: null });
  assert.equal((await repo.getTicketType(tipo.id)).pollarNotice, null);
});
