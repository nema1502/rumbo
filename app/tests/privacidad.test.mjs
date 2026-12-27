import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import "next/dist/server/node-environment-baseline.js";
import { renderToStaticMarkup } from "react-dom/server";
import "./lib/entorno.mjs";
import "./lib/dibujar.mjs";
import { LANG_HEADER } from "../src/i18n/types.ts";
import { stationCount } from "../src/lib/escaner-conteo.ts";

const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external.js");
const { workUnitAsyncStorage } = await import("next/dist/server/app-render/work-unit-async-storage.external.js");
const fuente = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

async function abrir(lang) {
  const { default: pagina } = await import("../src/app/privacidad/page.tsx");
  const request = { type: "request", phase: "render", headers: new Headers({ [LANG_HEADER]: lang }) };
  return workAsyncStorage.run({ route: "/privacidad" }, () => workUnitAsyncStorage.run(request, async () => renderToStaticMarkup(await pagina())));
}

for (const [lang, titulo, conteos, sinVisitas] of [
  ["es", "Privacidad", { inside: "entradas", handed: "canjes", visits: "visitas a stands" }, "no cuenta las visitas al sitio"],
  ["en", "Privacy", { inside: "check-ins", handed: "redemptions", visits: "booth visits" }, "does not count website visits"],
]) {
  test(`${lang}: la página explica los servicios, los permisos y los conteos reales`, async () => {
    const html = await abrir(lang);
    for (const palabra of [titulo, "Vercel", "Supabase", "Pollar", "Stellar", "Solana", sinVisitas, lang === "es" ? "Dejar de compartir" : "Stop sharing"]) {
      assert.ok(html.includes(palabra), palabra);
    }
    assert.ok(html.includes(lang === "es" ? "Las lecturas repetidas no vuelven a contar" : "Repeat scans do not count again"));
    assert.match(html, /datetime="\d{4}-\d{2}-\d{2}"/i);
    assert.ok(html.includes(lang === "es" ? "ni guarda la fecha de tu última visita" : "or store the date of your last visit"));
    // Recorrer todos los tipos que admite el escáner, no una lista copiada del aviso.
    const tipos = fuente("lib/escaner-api.ts").match(/export type StationKind = ([^;]+);/)[1];
    const reales = [...tipos.matchAll(/"(\w+)"/g)].map(([, kind]) => stationCount({ station: { kind }, passes: [] }, new Map()).kind);
    assert.deepEqual(reales.sort(), Object.keys(conteos).sort());
    for (const tipo of reales) assert.ok(html.includes(conteos[tipo]), tipo);
  });
}

test("revisar el aviso si se empieza a medir tráfico web", () => {
  const src = new URL("../src/", import.meta.url);
  const indicadores = /analytics|page_?views?|sendBeacon|site_?visits?|web_?visits?|last_?visit|visitas?_(web|sitio)|ultima_?visita/i;
  const archivos = readdirSync(src, { recursive: true }).filter((ruta) => /\.(tsx?|sql)$/.test(ruta) && !ruta.includes("privacidad"));
  assert.deepEqual(archivos.filter((ruta) => indicadores.test(ruta) || indicadores.test(fuente(ruta))), []);
});

test("enlace al pie y junto al envío individual, de equipo y de Solana", () => {
  const enlace = /href="\/privacidad"[^>]*>\s*\{t\("nav.privacidad"\)\}/;
  assert.match(fuente("app/layout.tsx").match(/<footer[\s\S]*?<\/footer>/)[0], enlace);
  for (const archivo of ["entry/SignUpScene", "entry/TeamSignUp", "evento/PollarSolana"]) {
    const formulario = fuente(`components/${archivo}.tsx`);
    const envio = formulario.slice(formulario.indexOf('<Boton type="submit"'), formulario.indexOf("</form>"));
    assert.match(envio.split(/<button|<Boton variante=|<SceneBar/)[0], enlace, archivo);
  }
});
