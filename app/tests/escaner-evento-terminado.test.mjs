import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import * as colaLib from "../src/lib/cola.ts";
import * as api from "../src/lib/escaner-api.ts";
import * as pendiente from "../src/lib/escaner-canje-pendiente.ts";
import * as refresco from "../src/lib/escaner-refresco.ts";
import * as stationCode from "../src/lib/station-code.ts";
import { escaner } from "../src/i18n/escaner.ts";

// De #68: una sesión de un evento que terminó no se adopta al cargar /scan: si los códigos del evento
// ya vencieron y no queda nada pendiente por subir, se borra y se avisa que el puesto se cerró; si
// queda algo pendiente, se conserva hasta sincronizarlo. Sin cámara ni red: el mismo arnés del
// escaner (tests/escaner-canje-pendiente.test.mjs), con los códigos de puesto reales (station-code.ts).
const require = createRequire(import.meta.url);
const tick = () => new Promise((resolve) => setImmediate(resolve));

function componente(path, imports, initial = []) {
  const slots = [...initial], effects = [], timers = [], intervals = [];
  let index = 0;
  const react = {
    useState(value) { const i = index++; if (!(i in slots)) slots[i] = value; return [slots[i], (v) => { slots[i] = typeof v === "function" ? v(slots[i]) : v; }]; },
    useRef(value) { const i = index++; return slots[i] ??= { current: value }; },
    useCallback(fn, deps) { const i = index++; const old = slots[i]; if (!old || deps.some((d, j) => d !== old.deps[j])) slots[i] = { deps, fn }; return slots[i].fn; },
    useEffect(fn, deps) { const i = index++; const old = slots[i]; if (!old || deps.some((d, j) => d !== old.deps[j])) { old?.cleanup?.(); slots[i] = { deps }; effects.push(() => { slots[i].cleanup = fn(); }); } },
  };
  const jsx = (type, props) => ({ type, props });
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  const timer = (fn, ms) => { const t = { fn, ms, active: true }; timers.push(t); return t; };
  new Function("require", "exports", "setTimeout", "clearTimeout", "setInterval", "clearInterval", source)(
    (name) => name === "react" ? react : name === "react/jsx-runtime" ? { jsx, jsxs: jsx } : name in imports ? imports[name] : require(name),
    exports, timer, (t) => { t.active = false; }, (fn, ms) => { const t = { fn, ms, active: true }; intervals.push(t); return t; }, (t) => { t.active = false; },
  );
  return { timers, intervals, dispose() { for (const slot of slots) slot?.cleanup?.(); }, render(name, props = {}) { index = 0; const tree = exports[name](props); while (effects.length) effects.shift()(); return tree; } };
}

function nodes(tree) {
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
}

const station = { id: "lunch", kind: "benefit", name: "Almuerzo", place: null, food: true };
const pass = { id: "AAAAAAAA", name: "Ana Prueba", benefits: [station.id], checkedInAt: "2026-01-01T09:00:00Z", redeemed: {} };
const dias = 24 * 60 * 60 * 1000;
const hace = (ms) => new Date(Date.now() - ms).toISOString();
/** Un evento con la foto que baja el servidor desde el cambio de #68: la foto vieja no traía el final. */
const evento = ({ startsAt = hace(3 * dias), endsAt = hace(2 * dias), ...rest } = {}) =>
  ({ id: "event", slug: "feria", name: "Feria de la comunidad", startsAt, endsAt, timezone: "UTC", place: "Santa Cruz", stations: [station], ...rest });
const snapshot = ({ event = evento(), ...rest } = {}) =>
  ({ event, station, passes: [structuredClone(pass)], publicKey: "test", generatedAt: new Date().toISOString(), stock: null, ...rest });

async function scanner({ photo = snapshot(), online = true, preset } = {}) {
  const queue = await colaLib.abrirCola();
  await queue.saveSession({ code: "MESAMESAMESA", token: "session", scannerId: "phone", snapshot: photo, savedAt: photo.generatedAt, clockOffsetMs: 0 });
  const requests = [], inflight = new Set();
  const track = (operation) => {
    const promise = Promise.resolve().then(operation);
    inflight.add(promise);
    return promise.finally(() => inflight.delete(promise));
  };
  const settle = async () => {
    do { await tick(); await Promise.all([...inflight]); } while (inflight.size);
    await tick();
  };
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const oldWindow = globalThis.window;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: online } });
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  if (preset) await preset(queue);
  const view = componente("../src/components/escaner/Escaner.tsx", {
    "@/components/ui.tsx": { Aviso: "Aviso", Boton: "Boton", Campo: "Campo", Chip: "Chip", Pantalla: "Pantalla" },
    "@/i18n/client.tsx": { useT: () => (key) => escaner.es[key] ?? key, useLang: () => "es" },
    "@/lib/cola.ts": { ...colaLib, abrirCola: async () => queue },
    "@/lib/escaner-api.ts": api,
    "@/lib/escaner-canje-pendiente.ts": pendiente,
    "@/lib/escaner-refresco.ts": refresco,
    "@/lib/http.ts": { postJson: (url, body) => track(async () => { requests.push({ url, body }); return { status: 200, data: { results: [], snapshot: null } }; }) },
    "@/lib/qr-live.ts": { clockOffset: () => 0 },
    "@/lib/reloj.ts": { measureClockOffset: async () => 0 },
    "@/lib/qr-verify.ts": { importEventKey: () => new Uint8Array(), verifyQrPayloadInBrowser: () => ({ ok: true, passId: pass.id, via: "printed" }) },
    "@/lib/station-code.ts": { ...stationCode },
    "./Camara.tsx": { Camara: "Camara" }, "./Manual.tsx": { Manual: "Manual" },
    "./ResumenStand.tsx": { ResumenStand: "ResumenStand" }, "./Veredicto.tsx": { Veredicto: "Veredicto" },
  });
  const render = () => view.render("Escaner");
  render(); await settle();
  const tree = () => nodes(render());
  const aviso = escaner.es["escaner.eventoTerminado"];
  return {
    queue, requests,
    avisoTerminado: () => tree().some((n) => n.type === "Aviso" && n.props.children === aviso),
    queAviso: () => tree().find((n) => n.type === "Aviso" && n.props.children === aviso)?.props?.children,
    escaneando: () => tree().some((n) => n.type === "Camara"),
    async cerca() { await settle(); return tree(); },
    close() { view.dispose(); if (oldNavigator) Object.defineProperty(globalThis, "navigator", oldNavigator); else delete globalThis.navigator; globalThis.window = oldWindow; },
  };
}

const entradaPendiente = async (queue, status = "pending") => {
  const entry = colaLib.nuevaEntrada({ eventId: "event", stationId: station.id, code: "MESAMESAMESA", action: "redeem", passId: pass.id, benefitId: station.id, scannerId: "phone", qr: "QR-PENDIENTE" });
  await queue.add({ ...entry, ...(status === "synced" ? { status: "synced", txHash: "tx" } : {}) });
  return entry;
};

test("una sesión de un evento que terminó hace dos días y sin pendientes se borra al cargar", async () => {
  const s = await scanner({ photo: snapshot({ event: evento({ startsAt: hace(3 * dias), endsAt: hace(2 * dias) }) }) });
  try {
    await s.cerca();
    assert.equal(await s.queue.getSession(), null, "la sesión guardada no se adopta: se borra");
    assert.equal(s.queAviso(), escaner.es["escaner.eventoTerminado"], "se avisa que el puesto se cerró porque el evento terminó");
    assert.ok(s.avisoTerminado());
    assert.equal(s.escaneando(), false, "queda en la pantalla de elegir puesto");
  } finally { s.close(); }
});

test("la foto vieja sin final vence un día y medio después del inicio", async () => {
  const s = await scanner({ photo: snapshot({ event: evento({ startsAt: hace(3 * dias), endsAt: null }) }) });
  try {
    await s.cerca();
    assert.equal(await s.queue.getSession(), null, "una foto guardada antes del cambio tampoco admite una sesión vencida");
    assert.equal(s.queAviso(), escaner.es["escaner.eventoTerminado"]);
  } finally { s.close(); }
});

test("con una lectura pendiente la sesión se conserva hasta subirlo", async () => {
  const s = await scanner({ photo: snapshot({ event: evento({ startsAt: hace(3 * dias), endsAt: hace(2 * dias) }) }), online: false, preset: (q) => entradaPendiente(q) });
  try {
    await s.cerca();
    const guardada = await s.queue.getSession();
    assert.ok(guardada, "la sesión se conserva: lo pendiente viaja con su ficha");
    assert.equal(guardada.snapshot.station.id, station.id);
    assert.equal(s.avisoTerminado(), false, "no se avisa nada: el puesto sigue abierto");
    assert.equal(s.escaneando(), true);
    assert.deepEqual((await s.queue.listPending("event")).length, 1, "lo pendiente no se toca");
  } finally { s.close(); }
});

test("una lectura ya sincronizada no impide cerrar el puesto vencido", async () => {
  const s = await scanner({ photo: snapshot({ event: evento({ startsAt: hace(3 * dias), endsAt: hace(2 * dias) }) }) });
  try {
    await entradaPendiente(s.queue, "synced");
    await s.cerca();
    assert.equal(await s.queue.getSession(), null, "lo que ya subió no conserva la sesión");
    assert.equal(s.queAviso(), escaner.es["escaner.eventoTerminado"]);
  } finally { s.close(); }
});

test("un evento sin vencer adopta la sesión guardada como siempre", async () => {
  // Arranca esta noche: los códigos siguen abiertos hasta un día y medio después del inicio.
  const s = await scanner({ photo: snapshot({ event: evento({ startsAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(), endsAt: null }) }) });
  try {
    await s.cerca();
    assert.ok(await s.queue.getSession(), "la sesión se adopta: los códigos del evento no vencieron");
    assert.equal(s.escaneando(), true);
    assert.equal(s.avisoTerminado(), false);
  } finally { s.close(); }
});
