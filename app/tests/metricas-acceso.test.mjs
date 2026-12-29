import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { StrKey } from "@stellar/stellar-sdk";
import { capturarConsola, entornoDePrueba, eventoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_ACCOUNTS = "pollar";
process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "prueba";
await import("next/dist/server/node-environment-baseline.js");
await import("./lib/dibujar.mjs");
const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external.js");
const { workUnitAsyncStorage } = await import("next/dist/server/app-render/work-unit-async-storage.external.js");
const { getRepo } = await import("../src/server/repo.ts");
const { ORGANIZER_COOKIE, sessionIdOf } = await import("../src/server/organizador.ts");
const { authorizePanelRequest, panelCookieName } = await import("../src/server/panel-sesion.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const repo = getRepo();
const equipo = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1));
const otra = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 2));
const lista = `${otra}, ${equipo}`;

async function sesion(publicKey, token, vencida = false) {
  const organizer = await repo.upsertOrganizer({ publicKey, provider: "pollar", name: "Prueba" });
  const expiresAt = new Date(Date.now() + (vencida ? -1 : 1) * 3600000).toISOString();
  await repo.createOrganizerSession({ id: sessionIdOf(token), organizerId: organizer.id, expiresAt });
  return `${ORGANIZER_COOKIE}=${token}`;
}
const vigente = await sesion(equipo, "vigente");
const vencida = await sesion(equipo, "vencida", true);
const ajena = await sesion(otra, "ajena");
const { event } = await eventoDePrueba(repo);
const clave = `${panelCookieName(event.slug)}=${await getOrCreateOrganizerKey(event.id)}`;
const pedir = (cookie, lang = "es") => pedido("https://example.com/api/metricas", { method: "GET", headers: { cookie, "x-rumbo-lang": lang } });

for (const pagina of [true, false]) {
  test(`${pagina ? "/metricas" : "/api/metricas"}: solo con sesión vigente del equipo, en cada pedido`, async () => {
    const abrir = pagina ? (await import("../src/app/metricas/page.tsx")).default : (await import("../src/app/api/metricas/route.ts")).GET;
    async function comprobar(cookie, status, lang) {
      const req = await pedir(cookie, lang);
      if (pagina) {
        const store = { type: "request", phase: "render", cookies: req.cookies, headers: req.headers };
        const render = () => workAsyncStorage.run({ route: "/metricas" }, () => workUnitAsyncStorage.run(store, () => abrir({ searchParams: Promise.resolve({}) })));
        if (status === 404) return assert.rejects(render, { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
        const html = renderToStaticMarkup(await render());
        assert.match(html, lang === "en" ? /Events created today/ : /Eventos creados hoy/);
        assert.doesNotMatch(html, new RegExp(equipo));
      } else {
        const res = await abrir(req);
        assert.equal(res.status, status);
        assert.match(res.headers.get("cache-control"), /no-store/);
        const body = await res.json();
        if (status === 404) assert.deepEqual(body, { error: "not_found" });
        else {
          assert.equal(body.timezone, "America/La_Paz");
          assert.equal(body.days.length, 1);
          assert.doesNotMatch(JSON.stringify(body), new RegExp(`${equipo}|${event.slug}`));
        }
      }
    }
    process.env.RUMBO_ACCOUNTS = "pollar";
    process.env.RUMBO_TEAM_ACCOUNTS = equipo;
    for (const cookie of ["", ajena, vencida, clave]) await comprobar(cookie, 404);
    process.env.RUMBO_TEAM_ACCOUNTS = lista;
    await comprobar(vigente, 200);
    await comprobar(vigente, 200, "en");
    process.env.RUMBO_TEAM_ACCOUNTS = otra;
    await comprobar(vigente, 404);
    const { lineas } = await capturarConsola(async () => {
      process.env.RUMBO_TEAM_ACCOUNTS = "";
      await comprobar(vigente, 404);
      process.env.RUMBO_TEAM_ACCOUNTS = `${equipo},${"G".repeat(56)}`;
      await comprobar(vigente, 404);
    });
    assert.match(lineas.join("\n"), /RUMBO_TEAM_ACCOUNTS/);
    assert.ok(lineas.every((line) => !line.includes(equipo)));
    process.env.RUMBO_TEAM_ACCOUNTS = lista;
    process.env.RUMBO_ACCOUNTS = "dev";
    await comprobar(vigente, 404);
  });
}

test("la cuenta del equipo no abre un panel ajeno y la clave del evento sí", async () => {
  process.env.RUMBO_ACCOUNTS = "pollar";
  process.env.RUMBO_TEAM_ACCOUNTS = lista;
  assert.equal((await authorizePanelRequest(await pedir(vigente), event.slug)).response.status, 401);
  assert.equal((await authorizePanelRequest(await pedir(clave), event.slug)).via, "key");
});
