// El escáner con un wifi que no contesta: su worker de verdad, con la red y el reloj en la mano.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const CODIGO = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const TROZO = "/_next/static/chunks/a1b2.js?dpl=x", LETRA = "/letras/inter-1.woff2";
const quieto = () => new Promise((r) => setTimeout(r, 20));

function celular(guardado) {
  const eventos = {}, relojes = new Map(), c = { ahora: 0, red: async () => new Response("del servidor"), pedidos: [], anotado: [], guardado: new Map(guardado) };
  let n = 0;
  const ruta = (x) => { const u = new URL(typeof x === "string" ? x : x.url, "https://rumbo.test"); return u.pathname + u.search; };
  const cache = {
    match: async (x, { ignoreSearch } = {}) => {
      const busca = (r) => (ignoreSearch ? r.split("?")[0] : r), hay = [...c.guardado].find(([r]) => busca(r) === busca(ruta(x)));
      return hay && new Response(hay[1]);
    },
    put: async (x, r) => { c.anotado.push(typeof x === "string" ? x : x.url); c.guardado.set(ruta(x), await r.text()); },
  };
  runInNewContext(CODIGO, {
    self: { location: { origin: "https://rumbo.test" }, addEventListener: (tipo, fn) => { eventos[tipo] = fn; } },
    URL, caches: { open: async () => cache }, fetch: (req) => { c.pedidos.push(ruta(req)); return c.red(req); },
    setTimeout: (fn, ms) => { relojes.set(++n, { a: c.ahora + ms, fn }); return n; }, clearTimeout: (id) => relojes.delete(id),
  });
  c.pasan = async (ms) => {
    await quieto();
    c.ahora += ms;
    for (const [id, reloj] of [...relojes]) if (reloj.a <= c.ahora) { relojes.delete(id); reloj.fn(); }
    await quieto();
  };
  c.abrir = (donde, mode) => {
    const vista = { suya: false };
    const respondWith = (p) => { vista.suya = true; Promise.resolve(p).then((r) => { vista.res = r; }, (e) => { vista.error = e; }); };
    eventos.fetch({ request: { url: new URL(donde, "https://rumbo.test").href, method: "GET", mode }, respondWith });
    return vista;
  };
  return c;
}
const muda = () => new Promise(() => {});

test("el wifi no contesta: la página guardada sale a los ocho segundos, y sus archivos sin preguntarle a nadie", async () => {
  const c = celular([["/scan", "el escáner"], [TROZO, "el código"], [LETRA, "la letra"]]);
  c.red = muda;
  const pagina = c.abrir("/scan", "navigate"), trozo = c.abrir(TROZO, "no-cors"), letra = c.abrir(LETRA, "cors");
  await c.pasan(7900);
  assert.equal(pagina.res, undefined, "todavía espera al servidor");
  assert.equal(await trozo.res.text(), "el código");
  assert.equal(await letra.res.text(), "la letra");
  assert.deepEqual(c.pedidos, ["/scan"]);
  await c.pasan(200);
  assert.equal(await pagina.res.text(), "el escáner");
});

test("sin nada guardado, a una red lenta se la sigue esperando", async () => {
  const c = celular([]);
  let contestar;
  c.red = () => new Promise((r) => { contestar = r; });
  const pagina = c.abrir("/scan", "navigate");
  await c.pasan(20_000);
  assert.equal(pagina.res, undefined);
  contestar(new Response("lento, pero llegó"));
  await quieto();
  assert.equal(await pagina.res.text(), "lento, pero llegó");
});

test("si el servidor contesta, manda él, y la página de ahora queda guardada", async () => {
  const c = celular([["/scan", "la de antes"]]), pagina = c.abrir("/scan", "navigate");
  await quieto();
  assert.equal(await pagina.res.text(), "del servidor");
  assert.equal(c.guardado.get("/scan"), "del servidor");
});

test("lo que va después del # no queda en el celular: es el código del puesto, y en el de muestra la clave de la credencial", async () => {
  const c = celular([]), pagina = c.abrir("/scan?lang=en#ABCDEFGHJKLM&de=HEL4LT3Z&k=clave", "navigate");
  await quieto();
  assert.equal(await pagina.res.text(), "del servidor");
  assert.deepEqual(c.anotado, ["https://rumbo.test/scan?lang=en"]);
});

test("lo de la API y lo de otros sitios no pasa por acá", () => {
  const c = celular([]);
  for (const ruta of ["/api/scan/sync", "https://fonts.gstatic.com/x.woff2", "https://otro.test/scan"]) assert.equal(c.abrir(ruta, "cors").suya, false, ruta);
});
