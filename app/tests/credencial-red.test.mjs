// La credencial guardada con un wifi que no contesta: el worker de verdad, con la red y el reloj en la mano.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const CODIGO = readFileSync(new URL("../public/credencial-sw.js", import.meta.url), "utf8");
const CLAVE = "a".repeat(22), ENLACE = "/p/AAAAAAAA?k=" + CLAVE, OTRO = "/p/BBBBBBBB?k=" + "b".repeat(22), SHELL = "/p/guardada";
const LETRA = "/letras/inter-1.woff2";
/** La huella del enlace se calcula en otro hilo: se espera de verdad, no por vueltas. */
const quieto = () => new Promise((r) => setTimeout(r, 40));
const hasta = async (listo) => { for (let i = 0; i < 400 && !listo(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(listo(), "no pasó lo que se esperaba"); };

function celular() {
  const eventos = {}, relojes = new Map(), guardado = new Map([[SHELL, "la copia"], [LETRA, "la letra"]]);
  const c = { ahora: 1_000_000, red: async () => new Response("del servidor"), guardado, relojes };
  let n = 0;
  const ruta = (x) => { const u = new URL(typeof x === "string" ? x : x.url, "https://rumbo.test"); return u.pathname + u.search; };
  const cache = {
    match: async (x) => (guardado.has(ruta(x)) ? new Response(guardado.get(ruta(x))) : undefined),
    put: async (x) => void guardado.set(ruta(x), ""),
  };
  runInNewContext(CODIGO, {
    self: { location: { origin: "https://rumbo.test" }, addEventListener: (tipo, fn) => { eventos[tipo] = fn; } },
    URL, Response, TextEncoder, crypto, caches: { open: async () => cache }, Date: { now: () => c.ahora }, fetch: (req) => c.red(req),
    setTimeout: (fn, ms, ...args) => { relojes.set(++n, { a: c.ahora + ms, fn: () => fn(...args) }); return n; }, clearTimeout: (id) => relojes.delete(id),
  });
  c.pasan = async (ms) => {
    await quieto();
    c.ahora += ms;
    for (const [id, reloj] of [...relojes]) if (reloj.a <= c.ahora) { relojes.delete(id); reloj.fn(); }
    await quieto();
  };
  c.marcas = () => [...guardado.keys()].filter((k) => k.includes("?de="));
  c.abrir = (donde, mode = "navigate") => {
    const vista = { suya: false };
    const respondWith = (p) => { vista.suya = true; Promise.resolve(p).then((r) => { vista.res = r; }, (e) => { vista.error = e; }); };
    eventos.fetch({ request: { url: new URL(donde, "https://rumbo.test").href, method: "GET", mode }, waitUntil: () => {}, respondWith });
    return vista;
  };
  return c;
}
const muda = () => new Promise(() => {});

test("si el servidor contesta a tiempo, manda él, y ese enlace queda anotado sin su clave", async () => {
  const c = celular(), v = c.abrir(ENLACE);
  await hasta(() => v.res && c.marcas().length);
  assert.equal(await v.res.text(), "del servidor");
  assert.equal(c.relojes.size, 0, "no queda ningún reloj andando");
  assert.match(c.marcas().join(), /^\/p\/guardada\?de=[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify([...c.guardado]).includes(CLAVE));
});

test("el wifi no contesta: a los ocho segundos se abre la copia, y lo que sigue sale del celular al toque", async () => {
  const c = celular();
  c.abrir(ENLACE);
  await hasta(() => c.marcas().length);
  c.red = muda;
  const v = c.abrir(ENLACE);
  await c.pasan(7900);
  assert.equal(v.res, undefined, "todavía espera al servidor");
  await c.pasan(200);
  await hasta(() => v.res);
  assert.match(v.res.headers.get("Location"), /^https:\/\/rumbo\.test\/p\/guardada#[0-9a-f]{64}$/);
  const pagina = c.abrir(SHELL), letra = c.abrir(LETRA, "cors");
  await c.pasan(0);
  await hasta(() => pagina.res && letra.res);
  assert.equal(await pagina.res.text(), "la copia");
  assert.equal(await letra.res.text(), "la letra");
});

test("un enlace que nunca se abrió acá no tiene copia: se sigue esperando al servidor", async () => {
  const c = celular();
  let contestar;
  c.red = () => new Promise((r) => { contestar = r; });
  const v = c.abrir(OTRO);
  await c.pasan(20_000);
  assert.equal(v.res, undefined);
  contestar(new Response("lento, pero llegó"));
  await hasta(() => v.res);
  assert.equal(await v.res.text(), "lento, pero llegó");
});

test("quien entró con su cuenta abre su credencial sin clave en el enlace: no tiene copia, y se espera al servidor", async () => {
  const c = celular();
  const primera = c.abrir("/p/AAAAAAAA");
  await hasta(() => primera.res);
  assert.deepEqual(c.marcas(), []);
  let contestar;
  c.red = () => new Promise((r) => { contestar = r; });
  const v = c.abrir("/p/AAAAAAAA");
  await c.pasan(20_000);
  assert.deepEqual([v.res, v.error], [undefined, undefined]);
  contestar(new Response("lento, pero llegó"));
  await hasta(() => v.res);
  assert.equal(await v.res.text(), "lento, pero llegó");
});

test("sin red no se espera nada, y con la red de vuelta manda otra vez el servidor", async () => {
  const c = celular();
  c.red = async () => { throw new TypeError("Failed to fetch"); };
  const v = c.abrir(ENLACE);
  await hasta(() => v.res);
  assert.match(v.res.headers.get("Location"), /\/p\/guardada#/);
  c.ahora += 60_000;
  c.red = async () => new Response("de vuelta");
  const otra = c.abrir(ENLACE);
  await hasta(() => otra.res);
  assert.equal(await otra.res.text(), "de vuelta");
});

test("lo del escáner, la API y lo de otros sitios no es suyo", () => {
  const c = celular();
  for (const ruta of ["/scan", "/api/pase/AAAAAAAA", "/admin", "https://otro.test/p/AAAAAAAA"]) assert.equal(c.abrir(ruta).suya, false, ruta);
});
