// Las letras las sirve Rumbo: ninguna pantalla le pide nada a otro servidor para dibujarse, y la credencial guardada las lleva puestas.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const abrir = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url));
const leer = (ruta) => abrir(ruta).toString("utf8");
const delSitio = (extension) => readdirSync(new URL("../../site/", import.meta.url)).filter((f) => f.endsWith(extension)).map((f) => `../site/${f}`);
const PAGINAS = ["src/app/layout.tsx", ...delSitio(".html")];
const HOJAS = ["src/app/letras.css", ...delSitio(".css")];
const letrasDe = (ruta) => [...leer(ruta).matchAll(/"\/letras\/([\w-]+\.woff2)"/g)].map((m) => m[1]);

test("ninguna página le pide las letras a otro servidor", () => {
  for (const ruta of [...PAGINAS, ...HOJAS, "public/sw.js", "public/credencial-sw.js"]) assert.doesNotMatch(leer(ruta), /fonts\.(?:googleapis|gstatic)\.com/, ruta);
});

test("cada letra que se nombra está en public/letras, con su licencia al lado", () => {
  const guardadas = readdirSync(new URL("../public/letras/", import.meta.url)).filter((f) => f.endsWith(".woff2"));
  assert.deepEqual([...new Set([...PAGINAS, ...HOJAS].flatMap(letrasDe))].sort(), guardadas.sort());
  for (const f of guardadas) assert.equal(abrir(`public/letras/${f}`).subarray(0, 4).toString("latin1"), "wOF2", f);
  for (const f of ["BricolageGrotesque-OFL.txt", "Inter-OFL.txt"]) assert.match(leer(`public/letras/${f}`), /SIL OPEN FONT LICENSE Version 1\.1/);
});

test("quien pide las letras de entrada pide las dos de siempre, y las otras quedan para el nombre que las necesite", () => {
  assert.equal(letrasDe("src/app/layout.tsx").length, 2);
  const fuentes = leer("src/app/layout.tsx").match(/<link [^>]*as="font"[^>]*>/g);
  assert.equal(fuentes?.filter((link) => link.includes('fetchPriority="low"')).length, 2);
  for (const ruta of PAGINAS) if (letrasDe(ruta).length) assert.deepEqual(letrasDe(ruta), ["bricolage-1.woff2", "inter-1.woff2"], ruta);
});

test("al guardar la credencial, el celular guarda también las letras que pide la página", async () => {
  const eventos = {}, guardado = [];
  const cache = { addAll: async (pedidos) => void guardado.push(...pedidos.map((p) => p.url)), put: async (ruta) => void guardado.push(ruta) };
  const html = '<link rel="preload" href="/letras/inter-1.woff2" as="font"/><script src="/_next/static/chunks/a.js?dpl=x"></script><img src="/letras/otra.png"/>';
  const self = { location: { origin: "https://rumbo.test" }, addEventListener: (tipo, fn) => { eventos[tipo] = fn; } };
  runInNewContext(leer("public/credencial-sw.js"), {
    self, URL, Request, caches: { open: async () => cache }, fetch: async () => new Response(html, { headers: { "Content-Type": "text/html" } }),
  });
  let listo;
  eventos.install({ waitUntil: (p) => { listo = p; } });
  await listo;
  assert.deepEqual(guardado, ["https://rumbo.test/letras/inter-1.woff2", "https://rumbo.test/_next/static/chunks/a.js?dpl=x", "/p/guardada"]);
});
