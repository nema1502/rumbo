import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { escaner } from "../src/i18n/escaner.ts";
import { readStationLink, stationLink } from "../src/lib/station-code.ts";

// El módulo todavía no existe en la base: cada regla falla por la función que falta, no por el runner.
const dispositivo = await import("../src/lib/escaner-dispositivo.ts").catch((error) => {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
  return {};
});
const fuente = (nombre) => readFile(new URL(`../src/components/escaner/${nombre}.tsx`, import.meta.url), "utf8");
const turno = () => new Promise((resolve) => setImmediate(resolve));
function entorno() {
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const pagina = new EventTarget();
  return { doc, pagina, visible(estado) { doc.visibilityState = estado; doc.dispatchEvent(new Event("visibilitychange")); } };
}

test("pantalla: pide screen, libera al ocultar/cerrar y recupera al volver sin duplicar", async () => {
  assert.equal(typeof dispositivo.mantenerPantalla, "function");
  const e = entorno();
  let pedidos = 0, liberados = 0;
  const nav = { wakeLock: { async request(tipo) { assert.equal(tipo, "screen"); pedidos++; return { async release() { liberados++; } }; } } };
  const cerrar = dispositivo.mantenerPantalla(e.doc, nav, e.pagina);
  await turno();
  assert.equal(pedidos, 1);
  e.visible("visible"); await turno(); assert.equal(pedidos, 1);
  e.visible("hidden"); await turno(); assert.equal(liberados, 1);
  e.visible("visible"); await turno(); assert.equal(pedidos, 2);
  cerrar(); await turno(); assert.equal(liberados, 2);
  e.visible("hidden"); e.visible("visible"); await turno(); assert.equal(pedidos, 2);
});

test("pantalla: API ausente o permiso rechazado no impide usar el puesto", async () => {
  assert.equal(typeof dispositivo.mantenerPantalla, "function");
  const e = entorno();
  dispositivo.mantenerPantalla(e.doc, {}, e.pagina)();
  let pedidos = 0;
  const cerrar = dispositivo.mantenerPantalla(e.doc, { wakeLock: { async request() { pedidos++; throw new Error("denegado"); } } }, e.pagina);
  await turno(); e.visible("hidden"); e.visible("visible"); await turno(); cerrar();
  assert.equal(pedidos, 2);
});

test("cámara: vuelve a pedir al regresar, limpia respuestas tardías y pagehide/pageshow", async () => {
  assert.equal(typeof dispositivo.mientrasVisible, "function");
  const e = entorno();
  const pendientes = [], vigentes = [];
  let paradas = 0;
  const cerrar = dispositivo.mientrasVisible((vigente) => {
    vigentes.push(vigente);
    return new Promise((resolve) => pendientes.push(() => resolve(() => paradas++)));
  }, e.doc, e.pagina);
  e.visible("hidden"); assert.equal(vigentes[0](), false);
  e.visible("visible"); assert.equal(pendientes.length, 2);
  pendientes[0](); await turno(); assert.equal(paradas, 1);
  pendientes[1](); await turno();
  e.pagina.dispatchEvent(new Event("pagehide")); await turno(); assert.equal(paradas, 2);
  e.pagina.dispatchEvent(new Event("pageshow")); assert.equal(pendientes.length, 3);
  cerrar(); pendientes[2](); await turno(); assert.equal(paradas, 3);
  e.pagina.dispatchEvent(new Event("pageshow")); assert.equal(pendientes.length, 3);
  const camara = await fuente("Camara");
  assert.match(camara, /mientrasVisible/);
  assert.match(camara, /vigente\(\)/);
  assert.match(camara, /cancelAnimationFrame/);
  assert.match(camara, /track\.stop\(\)/);
});

test("reintento visible y textos accionables en ambos idiomas conservan pegar credencial", async () => {
  assert.equal(escaner.es["escaner.reintentarCamara"], "Probar la cámara de nuevo");
  assert.equal(escaner.en["escaner.reintentarCamara"], "Try the camera again");
  assert.match(escaner.es["escaner.camaraPermiso"], /ajustes.*navegador/i);
  assert.match(escaner.en["escaner.camaraPermiso"], /browser.*settings/i);
  for (const idioma of ["es", "en"]) assert.match(escaner[idioma]["escaner.camaraNo"], /HTTPS/);
  const codigo = await fuente("Escaner");
  // No pisa un error síncrono de una cámara sin API al correr el efecto del padre.
  assert.ok(/if \(camaraRef.current !== "ok"\) setCamara\("ok"\)/.test(codigo), "recuperar solo una falla ya mostrada, no borrar una nueva");
  assert.match(codigo, /escaner.reintentarCamara/);
  assert.match(codigo, /escaner.codigoCredencial/);
});

test("fragmento: normaliza doce caracteres, borra antes de usar, no acepta longitudes inválidas", () => {
  assert.equal(typeof dispositivo.consumirCodigoFragmento, "function");
  for (const [hash, esperado] of [["#ABCD-EFGH-JKLM", "ABCDEFGHJKLM"], ["#abcd-efgh-jklm", "ABCDEFGHJKLM"], ["#ABC", null], ["#ABCDEFGHIJKLM", null], ["", null]]) {
    const location = { hash, pathname: "/scan", search: "?demo=1" };
    const llamadas = [];
    const history = { state: { previo: true }, replaceState(...args) { llamadas.push(args); location.hash = ""; } };
    assert.deepEqual(dispositivo.consumirCodigoFragmento(location, history), esperado && { code: esperado, from: null });
    assert.deepEqual(llamadas, hash ? [[{ previo: true }, "", "/scan?demo=1"]] : []);
    assert.equal(dispositivo.consumirCodigoFragmento(location, history), null);
  }
});

test("fragmento: en el evento de muestra dice también de qué credencial sale, y se borra entero de la dirección", () => {
  for (const accessKey of ["LGa2R2k-4kiOm_whZ0F-hg", "con/barra+y&más=cosas"]) {
    const from = { passId: "HEL4LT3Z", accessKey };
    const location = { hash: stationLink("ABCDEFGHJKLM", from).slice("/scan".length), pathname: "/scan", search: "" };
    const history = { state: null, replaceState: (_estado, _titulo, direccion) => void (location.va = direccion) };
    assert.deepEqual(dispositivo.consumirCodigoFragmento(location, history), { code: "ABCDEFGHJKLM", from });
    assert.equal(location.va, "/scan");
  }
  assert.equal(stationLink("ABCDEFGHJKLM"), "/scan#ABCDEFGHJKLM", "en los demás, solo el código");
  assert.deepEqual(readStationLink("ABCDEFGHJKLM&de=HEL4LT3Z"), { code: "ABCDEFGHJKLM", from: null }, "sin la clave no sirve de nada");
  assert.equal(readStationLink("ABC&de=HEL4LT3Z&k=clave"), null);
});

test("fragmento: abre una vez por el POST existente, después de restaurar la sesión; nunca calienta el hash", async () => {
  const codigo = await fuente("Escaner");
  assert.match(codigo, /consumirCodigoFragmento\(location, history\)/);
  assert.match(codigo, /fase !== "abriendo"/);
  assert.match(codigo, /codigoEnlaceRef.current = null;\s*setCodigo\(code\);\s*void abrirCodigo\(code\)/);
  assert.match(codigo, /postJson[^\n]*\("\/api\/scan\/open", \{ code, scannerId \}/);
  assert.doesNotMatch(codigo, /location\.href|console\.(log|warn|error)/);
  assert.match(codigo, /urlsRecursosSeguros/);
});

test("warm: excluye APIs, credenciales en fragmentos y orígenes ajenos; conserva recursos estáticos", () => {
  assert.equal(typeof dispositivo.urlsRecursosSeguros, "function");
  assert.deepEqual(dispositivo.urlsRecursosSeguros([
    "/scan", "/_next/static/chunks/respaldo.js", "/api/scan/open", "/scan#ABCD-EFGH-JKLM",
    "https://ajeno.test/track", "/letras/inter-1.woff2", "/_next/static/chunks/respaldo.js",
  ], "https://rumbo.test"), ["https://rumbo.test/scan", "https://rumbo.test/_next/static/chunks/respaldo.js", "https://rumbo.test/letras/inter-1.woff2"]);
});

test("al abrir prepara el respaldo antes de escanear y vuelve a calentar sus chunks", async () => {
  const codigo = await fuente("Escaner");
  assert.match(codigo, /await prepararRespaldoEd25519\(RESPALDO_ESPERA_MS\);\s*registrarServiceWorker\(\)/);
  assert.match(codigo, /const RESPALDO_ESPERA_MS = 5000;/);
  assert.match(codigo, /mantenerPantalla\(\)/);
});
