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

test("dos pestañas: liberar la consulta vieja después del canje no deshace la entrada, la entrega ni el cambio de mesa", async () => {
  const { abrir, guardar, copiaActual } = await import("../src/lib/credencial-local.ts");
  const datos = new Map();
  const db = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
  const clave = "c".repeat(22);
  const local = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const dispositivo = async () => local;
  const base = { live: { passId: "AAAAAAAA" }, view: { pass: { id: "AAAAAAAA" } } };
  const almuerzo = { id: "a", station: "Mesa A", redeemed: false, state: "pendiente" };
  const b = copiaActual(base, { consulta: 10, checkedIn: false, benefits: [almuerzo] });
  const entregado = { ...almuerzo, station: "Mesa B", redeemed: true, state: "canjeado" };
  const a = copiaActual(base, { consulta: 20, checkedIn: true, benefits: [entregado] });
  const id = await guardar(db, a, clave, dispositivo);
  await guardar(db, b, clave, dispositivo);
  const leer = async () => (await abrir(db, new URL(`https://rumbo.test/p/guardada#${id}`), dispositivo)).view;
  assert.deepEqual(await leer(), a.view);
  // Una consulta más nueva de la base puede corregir la mesa aunque aún no refleje lo confirmado en la cadena.
  const c = copiaActual(base, { consulta: 30, checkedIn: false, benefits: [{ ...almuerzo, station: "Mesa C" }] });
  await guardar(db, c, clave, dispositivo);
  assert.deepEqual(await leer(), { ...a.view, benefits: [{ ...entregado, station: "Mesa C" }] });
});

test("una escritura inicial lenta no pisa la mesa y el canje de la última consulta", async () => {
  const { abrir, guardar, copiaActual } = await import("../src/lib/credencial-local.ts");
  const datos = new Map();
  const db = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
  const clave = "b".repeat(22);
  const local = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const dispositivo = async () => local;
  const almuerzo = { id: "a", station: "Mesa A", redeemed: false, state: "pendiente" };
  const inicial = { live: { passId: "AAAAAAAA" }, view: { checkedIn: false, benefits: [almuerzo] } };
  const demora = Promise.withResolvers();
  const cifrando = Promise.withResolvers();
  let vigente = true;
  const primera = guardar(db, inicial, clave, () => { cifrando.resolve(); return demora.promise; }, () => vigente);
  await cifrando.promise;
  vigente = false;
  const canje = { ...almuerzo, station: "Mesa B", redeemed: true, state: "canjeado" };
  const estado = { checkedIn: true, benefits: [canje] };
  const actual = copiaActual(inicial, { ...estado, qr: "no guardar", live: "no reemplazar" });
  const id = await guardar(db, actual, clave, dispositivo);
  demora.resolve(local);
  await primera;
  for (const ruta of [`/p/AAAAAAAA?k=${clave}`, `/p/guardada#${id}`]) {
    assert.deepEqual(await abrir(db, new URL(ruta, "https://rumbo.test"), dispositivo), { ...inicial, view: estado });
  }
  assert.equal(datos.size, 2, "sin copias huérfanas");
});

test("la copia se abre por pase y clave exactos o por su acceso local, nunca por el último pase visto", async () => {
  const { guardar, abrir } = await import("../src/lib/credencial-local.ts");
  const datos = new Map();
  const db = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
  const key = "a".repeat(22);
  const ana = { live: { passId: "AAAAAAAA" }, view: { name: "Ana", checkedIn: false, benefits: [] } };
  const beto = { live: { passId: "BBBBBBBB" }, view: { name: "Beto", checkedIn: false, benefits: [] } };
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
  runInNewContext(readFileSync(new URL("../public/credencial-sw.js", import.meta.url), "utf8"), { self, URL, Response, fetch, TextEncoder, crypto, setTimeout, clearTimeout });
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
