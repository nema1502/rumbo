import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import * as colaLib from "../src/lib/cola.ts";
import * as api from "../src/lib/escaner-api.ts";
import * as anotar from "../src/lib/escaner-anotar.ts";
import * as pendiente from "../src/lib/escaner-canje-pendiente.ts";
import * as refresco from "../src/lib/escaner-refresco.ts";
import * as escanerTimeout from "../src/lib/escaner-timeout.ts";
import * as relectura from "../src/lib/escaner-relectura.ts";
import * as syncEstado from "../src/lib/escaner-sync-estado.ts";
import * as qrLuma from "../src/lib/qr-luma.ts";
import * as stationCode from "../src/lib/station-code.ts";
import { escaner } from "../src/i18n/escaner.ts";

// De #68: la lista de personas (nombres y dietas) no se queda en el celular cuando el evento terminó. Lo dice el
// servidor (401 expired), no el reloj del celular: si no queda nada por mandar ni por revisar, el puesto se cierra
// solo y se avisa; si queda algo, sigue a la vista, ya sin la lista. Sin cámara ni red: el mismo arnés del escáner
// (tests/escaner-canje-pendiente.test.mjs), con los códigos de puesto reales (station-code.ts).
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

const VENCIDO = { status: 401, data: { error: "expired" } };
const alDia = (body) => ({ status: 200, data: { results: body.items.map((i) => ({ clientId: i.clientId, status: "synced", txHash: "tx", error: null })), snapshot: null } });
async function scanner({ photo = snapshot(), online = true, preset, desfase = 0, enlace = null, servidor = () => VENCIDO } = {}) {
  const queue = await colaLib.abrirCola();
  await queue.saveSession({ code: "MESAMESAMESA", token: "session", scannerId: "phone", snapshot: photo, savedAt: photo.generatedAt, clockOffsetMs: desfase });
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
  const oldLocation = globalThis.location, oldHistory = globalThis.history;
  globalThis.location = { hash: "", pathname: "/scan", search: "" };
  globalThis.history = { state: null, replaceState() {} };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: online } });
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  if (preset) await preset(queue);
  const view = componente("../src/components/escaner/Escaner.tsx", {
    "@/components/ui.tsx": { Aviso: "Aviso", Boton: "Boton", Campo: "Campo", Chip: "Chip", Pantalla: "Pantalla" },
    "@/i18n/client.tsx": { useT: () => (key) => escaner.es[key] ?? key, useLang: () => "es" },
    "@/lib/cola.ts": { ...colaLib, abrirCola: async () => queue },
    "@/lib/escaner-api.ts": api,
    "@/lib/escaner-anotar.ts": anotar,
    "@/lib/escaner-timeout.ts": escanerTimeout,
    "@/lib/escaner-relectura.ts": relectura,
    "@/lib/escaner-sync-estado.ts": syncEstado,
    "@/lib/escaner-dispositivo.ts": { consumirCodigoFragmento: () => enlace, mantenerPantalla: () => () => {}, mientrasVisible: () => () => {}, urlsRecursosSeguros: (urls) => [...urls] },
    "@/lib/ed25519.ts": { prepararRespaldoEd25519: async () => true },
    "@/lib/escaner-canje-pendiente.ts": pendiente,
    "@/lib/escaner-refresco.ts": refresco,
    "@/lib/http.ts": { postJson: (url, body) => track(async () => { requests.push({ url, body }); return servidor(body, url); }) },
    "@/lib/qr-live.ts": { clockOffset: () => 0 },
    "@/lib/qr-luma.ts": qrLuma,
    "@/lib/reloj.ts": { measureClockOffset: async () => 0 },
    "@/lib/qr-verify.ts": { importEventKey: () => new Uint8Array(), verifyQrPayloadInBrowser: () => ({ ok: true, passId: pass.id, via: "printed" }) },
    "@/lib/station-code.ts": { ...stationCode },
    "./Camara.tsx": { Camara: "Camara" }, "./Manual.tsx": { Manual: "Manual" },
    "./ResumenStand.tsx": { ResumenStand: "ResumenStand" }, "./Veredicto.tsx": { Veredicto: "Veredicto" },
  });
  const render = () => view.render("Escaner");
  // Cargar la sesión, pintar el puesto, sincronizar y pintar lo que quedó.
  for (let i = 0; i < 6; i++) { render(); await settle(); }
  const tree = () => nodes(render());
  const aviso = escaner.es["escaner.eventoTerminado"];
  return {
    queue, requests,
    avisoTerminado: () => tree().some((n) => n.type === "Aviso" && [n.props.children].flat().includes(aviso)),
    queAviso: () => tree().filter((n) => n.type === "Aviso").flatMap((n) => n.props.children).find((texto) => texto === aviso),
    escaneando: () => tree().some((n) => n.type === "Camara"),
    async cerca() { await settle(); return tree(); },
    close() { view.dispose(); if (oldNavigator) Object.defineProperty(globalThis, "navigator", oldNavigator); else delete globalThis.navigator; globalThis.window = oldWindow; globalThis.location = oldLocation; globalThis.history = oldHistory; },
    chips: () => tree().filter((n) => n.type === "Chip").map((n) => n.props.children),
  };
}

const entradaPendiente = async (queue, status = "pending") => {
  const entry = colaLib.nuevaEntrada({ eventId: "event", stationId: station.id, code: "MESAMESAMESA", action: "redeem", passId: pass.id, benefitId: station.id, scannerId: "phone", qr: "QR-PENDIENTE" });
  await queue.add({ ...entry, ...(status === "synced" ? { status: "synced", txHash: "tx" } : {}) });
  return entry;
};

test("si el servidor dice que el evento terminó y no queda nada por mandar, el puesto se cierra solo y la lista se borra", async () => {
  const s = await scanner();
  try {
    await s.cerca();
    assert.equal(await s.queue.getSession(), null, "la sesión guardada, con la lista, se borra");
    assert.equal(s.queAviso(), escaner.es["escaner.eventoTerminado"], "se avisa que el puesto se cerró porque el evento terminó");
    assert.equal(s.escaneando(), false, "queda en la pantalla de elegir puesto");
  } finally { s.close(); }
});

test("un celular con la fecha adelantada no pierde el puesto en pleno evento, con señal ni sin señal", async () => {
  // Para este celular el evento terminó hace dos días; para el servidor (y con el desfase medido) está en curso.
  for (const online of [true, false]) {
    const s = await scanner({ online, desfase: -2.5 * dias, servidor: alDia });
    try {
      await s.cerca();
      assert.equal((await s.queue.getSession()).snapshot.passes.length, 1, "la lista sigue");
      assert.equal(s.escaneando(), true);
      assert.equal(s.avisoTerminado(), false);
    } finally { s.close(); }
  }
});

test("la foto de una versión anterior, sin el final, no se toma como vencida: un evento de varios días sigue abierto", async () => {
  const s = await scanner({ photo: snapshot({ event: evento({ startsAt: hace(2 * dias), endsAt: undefined }) }), servidor: alDia });
  try {
    await s.cerca();
    assert.ok(await s.queue.getSession());
    assert.equal(s.escaneando(), true);
  } finally { s.close(); }
});

test("sin señal no se borra nada: el puesto y lo pendiente esperan al servidor", async () => {
  const s = await scanner({ online: false, preset: (q) => entradaPendiente(q) });
  try {
    await s.cerca();
    assert.ok(await s.queue.getSession(), "la sesión se conserva: lo pendiente viaja con su ficha");
    assert.equal(s.avisoTerminado(), false, "no se avisa nada: el puesto sigue abierto");
    assert.equal(s.escaneando(), true);
    assert.deepEqual((await s.queue.listPending("event")).length, 1, "lo pendiente no se toca");
  } finally { s.close(); }
});

test("lo que no llegó a tiempo queda a la vista para revisar, pero la lista de personas se borra igual", async () => {
  const s = await scanner({ preset: (q) => entradaPendiente(q) });
  try {
    await s.cerca();
    const guardada = await s.queue.getSession();
    assert.ok(guardada, "el puesto sigue, para que se vea lo que falta");
    assert.deepEqual(guardada.snapshot.passes, [], "sin nombres ni dietas");
    assert.equal((await s.queue.counts("event")).rejected, 1);
    assert.ok(s.chips().includes(escaner.es["escaner.rechazado1"]), "la pantalla lo dice");
    assert.equal(s.avisoTerminado(), false);
  } finally { s.close(); }
});

test("una lectura ya sincronizada no impide cerrar el puesto vencido", async () => {
  const s = await scanner({ preset: (q) => entradaPendiente(q, "synced") });
  try {
    await s.cerca();
    assert.equal(await s.queue.getSession(), null, "lo que ya subió no conserva la sesión");
    assert.equal(s.queAviso(), escaner.es["escaner.eventoTerminado"]);
  } finally { s.close(); }
});

test("antes de cerrar se manda lo que quedó de otro evento; si no sale, el puesto espera, sin la lista", async () => {
  const deOtro = (q) => q.add(colaLib.nuevaEntrada({ eventId: "otro", stationId: "gate", code: "OTROOTROOTRO", token: "otra-ficha", action: "checkin", passId: "BBBBBBBB", benefitId: null, scannerId: "phone", qr: "QR-OTRO" }));
  for (const sale of [true, false]) {
    const s = await scanner({
      preset: deOtro,
      servidor: (body) => {
        if (body.token !== "otra-ficha") return VENCIDO;
        return sale ? alDia(body) : { status: 401, data: { error: "session_expired" } };
      },
    });
    try {
      await s.cerca();
      assert.ok(s.requests.some((r) => r.body.token === "otra-ficha"), "lo del otro evento se intentó mandar");
      const guardada = await s.queue.getSession();
      if (sale) assert.equal(guardada, null);
      else assert.deepEqual(guardada.snapshot.passes, []);
      assert.equal((await s.queue.listPendingAll()).length, sale ? 0 : 1);
    } finally { s.close(); }
  }
});

test("un evento sin vencer adopta la sesión guardada como siempre", async () => {
  const s = await scanner({ photo: snapshot({ event: evento({ startsAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(), endsAt: null }) }), servidor: alDia });
  try {
    await s.cerca();
    assert.ok(await s.queue.getSession(), "la sesión se adopta: los códigos del evento no vencieron");
    assert.equal(s.escaneando(), true);
    assert.equal(s.avisoTerminado(), false);
  } finally { s.close(); }
});

test("con el puesto viejo ya terminado, un enlace con el código de otro evento abre ese puesto", async () => {
  const nueva = snapshot({ event: { ...evento({ startsAt: hace(0), endsAt: null }), id: "nuevo" } });
  const s = await scanner({
    enlace: "NUEVONUEVONU",
    servidor: (body, url) => (url.endsWith("open") ? { status: 200, data: { ...nueva, session: { token: "ficha-nueva" } } } : body.token === "ficha-nueva" ? alDia(body) : VENCIDO),
  });
  try {
    await s.cerca();
    assert.equal((await s.queue.getSession())?.snapshot.event.id, "nuevo");
    assert.equal(s.escaneando(), true);
  } finally { s.close(); }
});
