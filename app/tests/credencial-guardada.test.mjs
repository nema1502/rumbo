import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { GET } = await import("../src/app/api/pase/[passId]/route.ts");

test("la consulta periódica conserva la mesa, solo con la clave correcta", async () => {
  const repo = getRepo();
  const evento = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, evento);
  const consultar = async (k) => GET(await pedido(`https://rumbo.test/api/pase/${pass.id}?k=${k}&fuente=base`, { method: "GET" }), { params: Promise.resolve({ passId: pass.id }) });
  assert.equal((await consultar("otra")).status, 404);
  const res = await consultar(await getOrCreateAccessKey(pass.id));
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal((await res.json()).benefits[0].station, evento.lunch.station);
});

test("la copia se abre por pase y clave exactos o por su acceso local, nunca por el último pase visto", async () => {
  const { guardar, abrir } = await import("../src/lib/credencial-local.ts");
  const datos = new Map();
  const db = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
  const key = "a".repeat(22);
  const ana = { live: { passId: "AAAAAAAA" }, name: "Ana" };
  const beto = { live: { passId: "BBBBBBBB" }, name: "Beto" };
  const generar = () => crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const local = await generar();
  const dispositivo = async () => local;
  const id = await guardar(db, ana, key, dispositivo);
  assert.equal(await guardar(db, ana, key, dispositivo), id);
  assert.notEqual(await guardar(db, beto, key, dispositivo), id);
  const leer = (ruta) => abrir(db, new URL(ruta, "https://rumbo.test"), dispositivo);
  await assert.rejects(abrir(db, new URL("https://rumbo.test/p/guardada#" + id), generar), { name: "OperationError" });
  // Ejecutar el worker real: no le corresponde el escáner, otra API, un recurso externo ni un POST.
  const eventos = {};
  const self = { location: { origin: "https://rumbo.test" }, addEventListener: (tipo, fn) => { eventos[tipo] = fn; } };
  const fetch = async () => { throw new Error("offline"); };
  runInNewContext(readFileSync(new URL("../public/credencial-sw.js", import.meta.url), "utf8"), { self, URL, Response, fetch, TextEncoder, crypto });
  const pedir = (ruta, method = "GET") => {
    let respuesta;
    eventos.fetch({ request: { url: new URL(ruta, self.location.origin).href, method, mode: "navigate" }, respondWith: (res) => { respuesta = res; } });
    return respuesta;
  };
  for (const ruta of ["/scan", "/api/pase/AAAAAAAA", "/admin", "https://otro.test/p/AAAAAAAA"]) assert.equal(pedir(ruta), undefined);
  assert.equal(pedir("/p/AAAAAAAA", "POST"), undefined);
  const redireccion = await pedir(`/p/AAAAAAAA?k=${key}&lang=en`);
  const destino = redireccion.headers.get("Location");
  assert.match(destino, /^https:\/\/rumbo\.test\/p\/guardada#[0-9a-f]{64}$/);
  assert.deepEqual(await leer(destino), ana);
  assert.deepEqual(await leer(`/p/AAAAAAAA?k=${key}&lang=en`), ana);
  assert.deepEqual(await leer(`/p/guardada#${id}`), ana);
  assert.deepEqual(await leer(`/p/BBBBBBBB?k=${key}`), beto);
  for (const ruta of ["/p/guardada", "/p/AAAAAAAA", `/p/AAAAAAAA?k=${key}&k=x`, `/p/AAAAAAAA?k=${"b".repeat(22)}#${id}`, `/scan?k=${key}`]) assert.equal(await leer(ruta), null);
  assert.ok(!JSON.stringify([...datos]).includes(key));
  assert.ok(!JSON.stringify([...datos]).includes("AAAAAAAA"));
  await assert.rejects(guardar({ ...db, setItem() { throw new Error("quota"); } }, ana, key, dispositivo), /quota/);
});
