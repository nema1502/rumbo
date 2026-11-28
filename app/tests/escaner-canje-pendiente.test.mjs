import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import * as colaLib from "../src/lib/cola.ts";
import * as api from "../src/lib/escaner-api.ts";
import * as pendiente from "../src/lib/escaner-canje-pendiente.ts";
import { escaner } from "../src/i18n/escaner.ts";

// Ejecuta los componentes reales con hooks y dispositivos controlados, sin cámara, red ni reloj real.
const require = createRequire(import.meta.url);
const tick = () => new Promise((resolve) => setImmediate(resolve));
function componente(path, imports, initial = []) {
  const slots = [...initial], effects = [], timers = [];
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
    exports, timer, (t) => { t.active = false; }, () => 0, () => {},
  );
  return { timers, render(name, props = {}) { index = 0; const tree = exports[name](props); while (effects.length) effects.shift()(); return tree; } };
}
const i18n = { useT: () => (key) => escaner.es[key] ?? key, useLang: () => "es" };
function nodes(tree) {
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
}
const station = { id: "breakfast", kind: "benefit", name: "Desayuno", place: null };
const pass = { id: "AAAAAAAA", name: "Ana Prueba", benefits: [station.id], checkedInAt: null, redeemed: {} };
const snapshot = (extra = {}) => ({ event: { id: "event", timezone: "UTC" }, station, passes: [structuredClone(pass)], publicKey: "test", generatedAt: new Date().toISOString(), stock: null, ...extra });
async function scanner({ photo = snapshot(), fresh = photo, online = true, verification = { ok: true, passId: pass.id, via: "printed" } } = {}) {
  const queue = await colaLib.abrirCola();
  await queue.saveSession({ code: "MESAMESAMESA", token: "session", scannerId: "phone", snapshot: photo, savedAt: photo.generatedAt, clockOffsetMs: 0 });
  const requests = [], verified = [];
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const oldWindow = globalThis.window;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: online } });
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const view = componente("../src/components/escaner/Escaner.tsx", {
    "@/components/ui.tsx": { Aviso: "Aviso", Boton: "Boton", Campo: "Campo", Chip: "Chip", Pantalla: "Pantalla" },
    "@/i18n/client.tsx": i18n,
    "@/lib/cola.ts": { ...colaLib, abrirCola: async () => queue },
    "@/lib/escaner-api.ts": api,
    "@/lib/escaner-canje-pendiente.ts": pendiente,
    "@/lib/http.ts": { postJson: async (url, body) => { requests.push({ url, body }); if (url.endsWith("open")) { if (fresh instanceof Error) throw fresh; return { status: 200, data: fresh }; } return { status: 200, data: { results: (body.items ?? []).map((item) => ({ clientId: item.clientId, status: "retry", error: "NotCheckedIn", txHash: null })), snapshot: null } }; } },
    "@/lib/qr-live.ts": { clockOffset: () => 0 },
    "@/lib/reloj.ts": { measureClockOffset: async () => 0 },
    "@/lib/qr-verify.ts": { importEventKey: () => new Uint8Array(), verifyQrPayloadInBrowser: async (text) => { verified.push(text); return verification; } },
    "@/lib/station-code.ts": { STATION_CODE_LENGTH: 12, normalizeStationCode: (s) => s },
    "./Camara.tsx": { Camara: "Camara" }, "./Manual.tsx": { Manual: "Manual" },
    "./ResumenStand.tsx": { ResumenStand: "ResumenStand" }, "./Veredicto.tsx": { Veredicto: "Veredicto" },
  });
  const render = () => view.render("Escaner");
  render(); await tick(); render(); await tick();
  return {
    queue, requests, verified,
    verdict: () => nodes(render()).find((n) => n.type === "Veredicto")?.props,
    async scan(qr = "EXACT-VERIFIED-QR") { nodes(render()).find((n) => n.type === "Camara").props.onLectura(qr); await tick(); await tick(); return this.verdict(); },
    close() { if (oldNavigator) Object.defineProperty(globalThis, "navigator", oldNavigator); else delete globalThis.navigator; globalThis.window = oldWindow; },
  };
}

test("la mesa pide una foto fresca una vez antes del aviso; una entrada recién llegada permite el canje normal", async () => {
  const s = await scanner({ fresh: snapshot({ passes: [{ ...pass, checkedInAt: "2026-01-01T09:00:00Z" }] }) });
  try {
    const v = await s.scan();
    assert.equal(s.requests.filter((r) => r.url.endsWith("open")).length, 1);
    assert.equal(v.veredicto.kind, "ok");
    assert.equal(v.onEntregar, undefined);
    assert.deepEqual(await s.queue.counts("event"), { pending: 1, synced: 0, duplicate: 0, rejected: 0 });
  } finally { s.close(); }
});

for (const [label, options] of [["online", {}], ["offline", { online: false }], ["refresh fallido", { fresh: new Error("timeout") }]]) {
  test(`Entregar igual ${label}: guarda una vez el QR verificado y no inventa una entrada`, async () => {
    const s = await scanner(options);
    try {
      const v = await s.scan();
      assert.equal(v.veredicto.name, pass.name);
      assert.equal(v.veredicto.reason, "not_checked_in");
      assert.equal(typeof v.onEntregar, "function");
      assert.equal((await s.queue.list("event")).length, 0);
      assert.equal(s.requests.filter((r) => r.url.endsWith("open")).length, options.online === false ? 0 : 1);
      await Promise.all([v.onEntregar(), v.onEntregar()]); await tick();
      const [entry, ...rest] = await s.queue.list("event");
      assert.equal(rest.length, 0);
      assert.deepEqual([entry.qr, entry.action, entry.passId, entry.benefitId, entry.code, entry.token, entry.status, entry.attempts], ["EXACT-VERIFIED-QR", "redeem", pass.id, station.id, "MESAMESAMESA", "session", "pending", 0]);
      assert.equal((await s.queue.usage("event")).get(pass.id).checkedInAt, null);
      assert.deepEqual(s.verified, ["EXACT-VERIFIED-QR"], "no vuelve a leer/verificar otro QR al confirmar");
      assert.equal(s.verdict().veredicto.kind, "ok");
      s.verdict().onCerrar();
      const repeated = await s.scan("ANOTHER-QR-SAME-PASS");
      assert.equal(repeated.veredicto.kind, "already");
      assert.equal(repeated.onEntregar, undefined);
      assert.equal((await s.queue.list("event")).length, 1);
    } finally { s.close(); }
  });
}

for (const [label, photo, verification] of [
  ["con cupo", snapshot({ stock: { total: 10, left: 10 } })],
  ["agotado", snapshot({ stock: { total: 0, left: 0 } })],
  ["foto vieja sin stock", snapshot({ stock: undefined })],
  ["sin beneficio", snapshot({ passes: [{ ...pass, benefits: [] }] })],
  ["desconocido", snapshot({ passes: [] })],
  ["firma inválida", snapshot(), { ok: false, reason: "invalid" }],
  ["QR vencido", snapshot(), { ok: false, reason: "expired", passId: pass.id }],
]) {
  test(`no ofrece ni guarda un canje pendiente: ${label}`, async () => {
    const s = await scanner({ photo, verification });
    try { const v = await s.scan(); assert.equal(v.onEntregar, undefined); assert.deepEqual(await s.queue.counts("event"), { pending: 0, synced: 0, duplicate: 0, rejected: 0 }); }
    finally { s.close(); }
  });
}

for (const [label, photo, action, reason] of [
  ["puerta", snapshot({ station: api.GATE_STATION }), "checkin"],
  ["stand", snapshot({ station: { ...station, kind: "stand" } }), "visit"],
  ["canje normal con cupo", snapshot({ passes: [{ ...pass, checkedInAt: "2026-01-01T09:00:00Z" }], stock: { total: 1, left: 1 } }), "redeem"],
  ["cupo agotado", snapshot({ passes: [{ ...pass, checkedInAt: "2026-01-01T09:00:00Z" }], stock: { total: 1, left: 0 } }), null, "sold_out"],
]) {
  test(`conserva la lectura normal: ${label}`, async () => {
    const s = await scanner({ photo });
    try {
      const v = await s.scan();
      assert.equal(v.onEntregar, undefined);
      assert.equal(v.veredicto.kind, action ? "ok" : "no");
      assert.equal(v.veredicto.reason, reason);
      assert.equal(v.veredicto.action, action ?? undefined);
      const entries = await s.queue.list("event");
      assert.equal(entries.length, action ? 1 : 0);
      if (action) assert.deepEqual([entries[0].action, entries[0].qr, entries[0].token], [action, "EXACT-VERIFIED-QR", "session"]);
      assert.equal(s.requests.filter((r) => r.url.endsWith("open")).length, 0);
    } finally { s.close(); }
  });
}

test("Siguiente descarta la autorización y otro QR no reemplaza el que espera confirmación", async () => {
  const s = await scanner({ online: false });
  try {
    const first = await s.scan();
    await s.scan("OTHER-QR");
    assert.deepEqual(s.verified, ["EXACT-VERIFIED-QR"]);
    first.onCerrar();
    await first.onEntregar();
    assert.equal((await s.queue.list("event")).length, 0);
    assert.equal(s.verdict(), undefined);
  } finally { s.close(); }
});

test("el aviso accionable conserva el nombre, no vence y el botón no propaga el toque", () => {
  let delivered = 0, closed = 0, stopped = 0;
  const view = componente("../src/components/escaner/Veredicto.tsx", {
    "@/i18n/client.tsx": i18n, "@/i18n/index.ts": { formatDate: () => "", sameDay: () => true },
    "@/lib/credential-kinds.ts": { kindLabelKey: () => "attendee" },
  });
  const props = { veredicto: { kind: "no", reason: "not_checked_in", name: pass.name, passId: pass.id }, puesto: station, timezone: "UTC", onCerrar: () => closed++, onEntregar: () => delivered++ };
  const tree = view.render("Veredicto", props);
  assert.equal(view.timers.filter((t) => t.active).length, 0);
  assert.ok(nodes(tree).some((n) => n.props.children === pass.name));
  const button = nodes(tree).find((n) => n.type === "button" && n.props.children === "Entregar igual");
  assert.ok(button);
  button.props.onClick({ stopPropagation: () => stopped++ });
  assert.deepEqual([delivered, stopped, closed], [1, 1, 0]);
  assert.match(JSON.stringify(tree), /pendiente.*puerta/i);
  assert.equal(tree.props.style.overflowY, "auto", "el aviso largo permite llegar a los botones en una pantalla chica");
  let focused = "", prevented = 0;
  const first = { focus: () => focused = "first" }, last = { focus: () => focused = "last" };
  const key = (target, shiftKey) => tree.props.onKeyDown({ key: "Tab", target, shiftKey, currentTarget: { querySelectorAll: () => [first, last] }, preventDefault: () => prevented++ });
  key(last, false); assert.equal(focused, "first");
  key(first, true); assert.equal(focused, "last");
  assert.equal(prevented, 2);
  view.render("Veredicto", { ...props, onEntregar: undefined });
  assert.equal(view.timers.filter((t) => t.active).length, 1, "el aviso normal todavía se cierra solo");
});
