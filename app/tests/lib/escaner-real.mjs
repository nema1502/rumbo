// El escáner de verdad (components/escaner/Escaner.tsx), montado sin navegador: corren su cola, sus reglas y sus textos, y la cámara,
// la red y el reloj los maneja la prueba. Lo usan las pruebas de las mesas y las de la puerta.
import assert from "node:assert/strict";
import * as colaLib from "../../src/lib/cola.ts";
import * as api from "../../src/lib/escaner-api.ts";
import * as anotar from "../../src/lib/escaner-anotar.ts";
import * as pendiente from "../../src/lib/escaner-canje-pendiente.ts";
import * as refresco from "../../src/lib/escaner-refresco.ts";
import * as escanerTimeout from "../../src/lib/escaner-timeout.ts";
import * as http from "../../src/lib/http.ts";
import * as relectura from "../../src/lib/escaner-relectura.ts";
import * as syncEstado from "../../src/lib/escaner-sync-estado.ts";
import * as qrLuma from "../../src/lib/qr-luma.ts";
import * as stationCode from "../../src/lib/station-code.ts";
import { escaner } from "../../src/i18n/escaner.ts";
import { SCENE_PARTS, componente, nodes } from "./componente.mjs";

export const tick = () => new Promise((resolve) => setImmediate(resolve));
export const i18n = { useT: () => (key) => escaner.es[key] ?? key, useLang: () => "es" };
export const station = { id: "breakfast", kind: "benefit", name: "Desayuno", place: null };
export const pass = { id: "AAAAAAAA", name: "Ana Prueba", benefits: [station.id], checkedInAt: null, redeemed: {} };
export const snapshot = (extra = {}) => ({ event: { id: "event", timezone: "UTC" }, station, passes: [structuredClone(pass)], publicKey: "test", generatedAt: new Date().toISOString(), stock: null, ...extra });
// Por defecto, el aviso de una entrada no contesta nunca (nadie lo espera) y la pregunta de un canje contesta ok.
const noted = (url, body) => body.item.action === "redeem" ? Promise.resolve({ status: 200, data: { clientId: body.item.clientId, status: "noted", error: null } }) : new Promise(() => {});
export async function scanner({ savedQueue, photo = snapshot(), fresh = photo, online = true, verification = { ok: true, passId: pass.id, via: "printed" }, code = "MESAMESAMESA", token = "session", transport, qrVerifier, noteReply = noted, anotarLib = anotar, esperas = {} } = {}) {
  const queue = savedQueue ?? await colaLib.abrirCola();
  await queue.saveSession({ code, token, scannerId: "phone", snapshot: photo, savedAt: photo.generatedAt, clockOffsetMs: 0 });
  const requests = [], verified = [], inflight = new Set();
  // Espera las operaciones reales de las rutas/firmas, no un número supuesto de vueltas del event loop.
  const track = (operation) => {
    const promise = Promise.resolve().then(operation);
    inflight.add(promise);
    return promise.finally(() => inflight.delete(promise));
  };
  // Entre una operación y la que sigue hay unas vueltas sin nada en camino: recién con tres seguidas se da por quieto.
  const settle = async () => {
    for (let quiet = 0; quiet < 3; quiet++) {
      await tick();
      if (inflight.size) quiet = -1;
      await Promise.all([...inflight]);
    }
  };
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const oldWindow = globalThis.window;
  const oldLocation = globalThis.location, oldHistory = globalThis.history;
  // Sin enlace con código: el puesto sale de la sesión guardada, como antes de #20.
  globalThis.location = { hash: "", pathname: "/scan", search: "" };
  globalThis.history = { state: null, replaceState() {} };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: online } });
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const view = componente("components/escaner/Escaner.tsx", {
    ...SCENE_PARTS,
    "@/components/ui.tsx": { Aviso: "Aviso", Boton: "Boton", Campo: "Campo", Chip: "Chip" },
    "@/i18n/client.tsx": i18n,
    "@/lib/cola.ts": { ...colaLib, abrirCola: async () => queue },
    "@/lib/escaner-api.ts": api,
    "@/lib/escaner-anotar.ts": anotarLib,
    "@/lib/escaner-canje-pendiente.ts": pendiente,
    "@/lib/escaner-refresco.ts": refresco,
    "@/lib/escaner-timeout.ts": escanerTimeout,
    "@/lib/escaner-relectura.ts": relectura,
    "@/lib/escaner-sync-estado.ts": syncEstado,
    // `esperas`: los topes de cada pedido, para achicarlos en una prueba.
    "@/lib/http.ts": { ...http, ...esperas, postJson: (url, body, ms) => url.endsWith("anotar") ? (requests.push({ url, body, ms }), noteReply(url, body, queue)) : track(async () => { requests.push({ url, body }); if (transport) return transport(url, body); if (url.endsWith("open")) { if (fresh instanceof Error) throw fresh; return { status: 200, data: fresh }; } return { status: 200, data: { results: (body.items ?? []).map((item) => ({ clientId: item.clientId, status: "retry", error: "NotCheckedIn", txHash: null })), snapshot: null } }; }) },
    "@/lib/qr-live.ts": { clockOffset: () => 0 },
    "@/lib/qr-luma.ts": qrLuma,
    "@/lib/reloj.ts": { measureClockOffset: async () => 0 },
    "@/lib/qr-verify.ts": { importEventKey: qrVerifier?.importEventKey ?? (() => new Uint8Array()), verifyQrPayloadInBrowser: (text, key, at, gate) => track(async () => { verified.push(text); return qrVerifier ? qrVerifier.verifyQrPayloadInBrowser(text, key, at, gate) : verification; }) },
    "@/lib/station-code.ts": { STATION_CODE_LENGTH: 12, normalizeStationCode: (s) => s, formatStationCode: stationCode.formatStationCode, parseStationCodeInput: stationCode.parseStationCodeInput, stationCodesExpired: stationCode.stationCodesExpired },
    // Pantalla, visibilidad y enlace del puesto (#20) tienen sus propias pruebas en escaner-dispositivo.test.mjs.
    "@/lib/escaner-dispositivo.ts": { consumirCodigoFragmento: () => null, mantenerPantalla: () => () => {}, mientrasVisible: () => () => {}, urlsRecursosSeguros: (urls) => [...urls] },
    "@/lib/ed25519.ts": { prepararRespaldoEd25519: async () => true },
    "./Camara.tsx": { Camara: "Camara" }, "./Manual.tsx": { Manual: "Manual" },
    "./ResumenStand.tsx": { ResumenStand: "ResumenStand" }, "./Veredicto.tsx": { Veredicto: "Veredicto" },
  });
  const render = () => view.render("Escaner");
  render(); await settle(); render(); await settle();
  return {
    queue, requests, verified, timers: view.timers, intervals: view.intervals, render,
    verdict: () => nodes(render()).find((n) => n.type === "Veredicto")?.props,
    async scan(qr = "EXACT-VERIFIED-QR") {
      nodes(render()).find((n) => n.type === "Camara").props.onLectura(qr);
      await settle();
      // Con una base de verdad, entre una operación seguida y la siguiente pasa más de una vuelta del event loop y
      // settle() puede volver con la lista vacía un instante antes del pedido que sigue: se espera hasta el veredicto.
      for (let i = 0; i < 200 && !this.verdict(); i++) { await new Promise((resolve) => setTimeout(resolve, 25)); await settle(); }
      return this.verdict();
    },
    /** Un cuadro de la cámara que tendría que pasar de largo: espera un rato y devuelve el veredicto, si igual salió uno. */
    async ignored(qr) {
      nodes(render()).find((n) => n.type === "Camara").props.onLectura(qr);
      await settle();
      await new Promise((resolve) => setTimeout(resolve, 150));
      return this.verdict();
    },
    /** Una lectura escrita a mano, por el formulario del escáner. */
    async typed(qr) {
      nodes(render()).find((n) => n.type === "Boton" && n.props.children === escaner.es["escaner.escribir"]).props.onClick();
      nodes(render()).find((n) => n.type === "Campo" && n.props.id === "esc-credencial").props.onChange({ target: { value: qr } });
      nodes(render()).find((n) => n.type === "form" && n.props.className === "esc-texto").props.onSubmit({ preventDefault() {}, currentTarget: { querySelector: () => ({ blur: () => (this.keyboardClosed = true) }) } });
      await settle();
      for (let i = 0; i < 200 && !this.verdict(); i++) { await new Promise((resolve) => setTimeout(resolve, 25)); await settle(); }
      return this.verdict();
    },
    async fire(timer) { assert.ok(timer?.active, "el componente programó la sincronización"); timer.fn(); await settle(); render(); await settle(); },
    close() { view.dispose(); if (oldNavigator) Object.defineProperty(globalThis, "navigator", oldNavigator); else delete globalThis.navigator; globalThis.window = oldWindow; globalThis.location = oldLocation; globalThis.history = oldHistory; },
  };
}
