import assert from "node:assert/strict";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, pedido } from "./lib/entorno.mjs";
import { navegador } from "./lib/navegador-falso.mjs";
import { dibujar } from "./lib/dibujar.mjs";

function render(elemento, lang) {
  return dibujar(SearchParamsContext, { value: new URLSearchParams(), children: elemento }, lang);
}

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { changeEventSlug } = await import("../src/server/kit/direccion.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { panelCookieName, panelTicket } = await import("../src/server/panel-sesion.ts");
const entrar = await import("../src/app/api/admin/[slug]/entrar/route.ts");
const repo = getRepo();
const evento = await createEventFromTemplate(repo, { name: "Encuentro privado", template: "meetup", lang: "es", startsAtLocal: "2027-02-01T09:00", place: "Sucre", organizerName: "GDG" });
const anterior = evento.slug;
const actual = "direccion-nueva";
assert.ok((await changeEventSlug(evento, actual)).ok);
const falta = "no-existe";
const ctx = (slug) => ({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) });

for (const ruta of ["admin", "vivo"]) {
  test(`GET /api/${ruta}: sin acceso siempre el mismo 401`, async () => {
    const { GET } = await import(`../src/app/api/${ruta}/[slug]/route.ts`);
    for (const slug of [falta, anterior, actual]) {
      const res = await GET(await pedido(`http://localhost/api/${ruta}/${slug}`, { method: "GET" }), ctx(slug));
      assert.deepEqual([res.status, await res.json()], [401, { error: "unauthorized" }]);
    }
  });
}

test("entrar solo revela la dirección nueva con la clave correcta", async () => {
  const abrir = async (slug, key) => entrar.GET(await pedido(`http://localhost/api/admin/${slug}/entrar?k=${key}`, { method: "GET" }), ctx(slug));
  for (const slug of [anterior, actual, falta]) {
    const res = await abrir(slug, "incorrecta");
    assert.deepEqual([res.status, res.headers.get("location"), res.headers.get("set-cookie")], [303, `/admin/${slug}?error=clave`, null]);
  }
  const res = await abrir(anterior, await getOrCreateOrganizerKey(evento.id));
  assert.equal(res.headers.get("location"), `/admin/${actual}`);
  assert.ok(res.cookies.has(panelCookieName(actual)));
});

for (const ruta of ["admin/[slug]", "admin/[slug]/armar", "admin/[slug]/informe", "admin/[slug]/importar", "admin/[slug]/publicando", "admin/[slug]/stands", "vivo/[slug]"]) {
  test(`${ruta}: la misma entrada y metadatos para un borrador y una dirección inexistente`, async () => {
    const pagina = await import(`../src/app/${ruta}/page.tsx`);
    for (const lang of ["es", "en"]) {
      const ver = (slug) => navegador({ lang }).pide(async () => {
        const elemento = await pagina.default(ctx(slug));
        const html = render(elemento, lang);
        assert.ok(html.includes(`/api/admin/${slug}/entrar`));
        assert.ok(!html.includes(evento.name));
        return { html: html.replaceAll(slug, "evento"), meta: await pagina.generateMetadata(ctx(slug)) };
      });
      const referencia = await ver(falta);
      assert.ok(referencia.html);
      for (const slug of [actual, anterior]) assert.deepEqual(await ver(slug), referencia);
    }
  });
}

test("una sesión anterior sigue el cambio de dirección y los eventos publicados conservan su nombre", async () => {
  const pagina = await import("../src/app/admin/[slug]/page.tsx");
  const key = await getOrCreateOrganizerKey(evento.id);
  const titular = navegador({ cookies: { [panelCookieName(anterior)]: panelTicket(evento.id, key) } });
  assert.deepEqual(await titular.pide(() => pagina.default(ctx(anterior))), { va: `/admin/${actual}` });
  assert.deepEqual(await titular.pide(() => pagina.default(ctx(actual))), { va: `/admin/${actual}/armar` });
  const { event } = await eventoDePrueba(repo);
  const entrada = await navegador().pide(() => pagina.default(ctx(event.slug)));
  assert.ok(render(entrada).includes(event.name));
});
