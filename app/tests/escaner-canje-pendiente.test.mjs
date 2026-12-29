import assert from "node:assert/strict";
import { test } from "node:test";
import { SCENE_PARTS, componente, nodes } from "./lib/componente.mjs";
import * as colaLib from "../src/lib/cola.ts";
import * as api from "../src/lib/escaner-api.ts";
import * as anotar from "../src/lib/escaner-anotar.ts";
import * as pendiente from "../src/lib/escaner-canje-pendiente.ts";
import * as refresco from "../src/lib/escaner-refresco.ts";
import * as escanerTimeout from "../src/lib/escaner-timeout.ts";
import * as relectura from "../src/lib/escaner-relectura.ts";
import * as syncEstado from "../src/lib/escaner-sync-estado.ts";
import * as qrLuma from "../src/lib/qr-luma.ts";
import { escaner } from "../src/i18n/escaner.ts";
import * as stationCode from "../src/lib/station-code.ts";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();

// Ejecuta los componentes reales con hooks y dispositivos controlados, sin cámara, red ni reloj real.
const tick = () => new Promise((resolve) => setImmediate(resolve));
const i18n = { useT: () => (key) => escaner.es[key] ?? key, useLang: () => "es" };
const station = { id: "breakfast", kind: "benefit", name: "Desayuno", place: null };
const pass = { id: "AAAAAAAA", name: "Ana Prueba", benefits: [station.id], checkedInAt: null, redeemed: {} };
const snapshot = (extra = {}) => ({ event: { id: "event", timezone: "UTC" }, station, passes: [structuredClone(pass)], publicKey: "test", generatedAt: new Date().toISOString(), stock: null, ...extra });
// Por defecto, el aviso de una entrada no contesta nunca (nadie lo espera) y la pregunta de un canje contesta ok.
const noted = (url, body) => body.item.action === "redeem" ? Promise.resolve({ status: 200, data: { clientId: body.item.clientId, status: "noted", error: null } }) : new Promise(() => {});
async function scanner({ savedQueue, photo = snapshot(), fresh = photo, online = true, verification = { ok: true, passId: pass.id, via: "printed" }, code = "MESAMESAMESA", token = "session", transport, qrVerifier, noteReply = noted, anotarLib = anotar } = {}) {
  const queue = savedQueue ?? await colaLib.abrirCola();
  await queue.saveSession({ code, token, scannerId: "phone", snapshot: photo, savedAt: photo.generatedAt, clockOffsetMs: 0 });
  const requests = [], verified = [], inflight = new Set();
  // Espera las operaciones reales de las rutas/firmas, no un número supuesto de vueltas del event loop.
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
    "@/lib/http.ts": { postJson: (url, body, ms) => url.endsWith("anotar") ? (requests.push({ url, body, ms }), noteReply(url, body, queue)) : track(async () => { requests.push({ url, body }); if (transport) return transport(url, body); if (url.endsWith("open")) { if (fresh instanceof Error) throw fresh; return { status: 200, data: fresh }; } return { status: 200, data: { results: (body.items ?? []).map((item) => ({ clientId: item.clientId, status: "retry", error: "NotCheckedIn", txHash: null })), snapshot: null } }; }) },

    "@/lib/qr-live.ts": { clockOffset: () => 0 },
    "@/lib/qr-luma.ts": qrLuma,
    "@/lib/reloj.ts": { measureClockOffset: async () => 0 },
    "@/lib/qr-verify.ts": { importEventKey: qrVerifier?.importEventKey ?? (() => new Uint8Array()), verifyQrPayloadInBrowser: (text, key, at) => track(async () => { verified.push(text); return qrVerifier ? qrVerifier.verifyQrPayloadInBrowser(text, key, at) : verification; }) },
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

test("el stand abierto conserva el resumen sin señal, pero no los enlaces a sus contactos y a su caja", async () => {
  const resumen = componente("components/escaner/ResumenStand.tsx", {
    ...SCENE_PARTS,
    "@/components/ui.tsx": { Chip: "Chip" },
    "@/i18n/client.tsx": i18n,
    "@/i18n/index.ts": {},
    "@/lib/station-code.ts": { formatStationCode: (code) => code },
  });
  for (const online of [false, true]) {
    const s = await scanner({ online, photo: snapshot({ station: { ...station, kind: "stand" } }) });
    try {
      const stand = nodes(s.render()).find((n) => n.type === "ResumenStand");
      assert.ok(stand);
      const tree = resumen.render("ResumenStand", stand.props);
      assert.equal(nodes(tree).some((n) => n.props?.href), online);
      const cobrar = nodes(s.render()).find((n) => n.props?.className?.includes("charge-link"));
      assert.equal(cobrar?.props.href, online ? "/stand/MESA-MESA-MESA/cobrar" : undefined);
    } finally {
      s.close();
    }
  }
});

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

for (const [label, fresh] of [["con foto", snapshot()], ["con la red caída", new Error("timeout")]]) {
  test(`una fila de lecturas sin entrada pide la foto fresca una sola vez, ${label}`, async () => {
    const s = await scanner({ fresh });
    try {
      for (const qr of ["QR-1", "QR-2", "QR-3"]) {
        const v = await s.scan(qr);
        assert.equal(v.veredicto.reason, "not_checked_in");
        assert.equal(typeof v.onEntregar, "function", "lo que ve quien escanea no cambia con el freno");
        v.onCerrar();
      }
      assert.deepEqual(s.verified, ["QR-1", "QR-2", "QR-3"]);
      assert.equal(s.requests.filter((r) => r.url.endsWith("open")).length, 1);
    } finally { s.close(); }
  });
}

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
      assert.equal(s.requests.filter((r) => r.url.endsWith("anotar")).length, 0, "Entregar igual no pregunta: la puerta no lo marcó y queda como en #15");
      s.verdict().onCerrar();
      // #24: tras el verde confirmado, la cámara ignora en silencio el mismo pase aunque el QR haya rotado.
      assert.equal(await s.scan("ROTATED-QR-SAME-PASS"), undefined);
      assert.equal(s.verified.at(-1), "ROTATED-QR-SAME-PASS");
      // Escrito a mano no hay filtro: el canje confirmado ya cuenta como entregado.
      const repeated = await s.typed("ANOTHER-QR-SAME-PASS");
      assert.equal(repeated.veredicto.kind, "already");
      assert.equal(s.keyboardClosed, true, "el teclado del celular no tapa el resultado");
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

// #28: el evento vencido no ofrece reabrir y deja lo pendiente para revisar; la ficha vencida sigue esperando.
for (const [error, aviso, reabre, estado, motivo] of [
  ["expired", "escaner.codigoVencido", false, "rejected", "evento vencido"],
  ["session_expired", "escaner.sesionVencida", true, "pending", null],
]) {
  test(`un canje pendiente ante 401 ${error}: aviso ${aviso}, ${reabre ? "con" : "sin"} volver a abrir, queda ${estado}`, async () => {
    let rechaza = false;
    const transport = async (url, body) => {
      if (url.endsWith("open")) return { status: 200, data: snapshot() };
      if (rechaza) return { status: 401, data: { error } };
      return { status: 200, data: { results: (body.items ?? []).map((item) => ({ clientId: item.clientId, status: "retry", error: "NotCheckedIn", txHash: null })), snapshot: null } };
    };
    const s = await scanner({ transport });
    try {
      const v = await s.scan();
      await v.onEntregar();
      assert.deepEqual(await s.queue.counts("event"), { pending: 1, synced: 0, duplicate: 0, rejected: 0 });
      rechaza = true;
      await s.fire(s.timers.find((timer) => timer.active));
      const [entry, ...rest] = await s.queue.list("event");
      assert.equal(rest.length, 0);
      assert.deepEqual([entry.status, entry.lastError], [estado, motivo]);
      const avisos = nodes(s.render()).filter((n) => n.type === "Aviso");
      const delVencimiento = avisos.find((n) => [n.props.children].flat(Infinity).includes(escaner.es[aviso]));
      assert.ok(delVencimiento, `se ve ${aviso}`);
      const boton = nodes(delVencimiento).find((n) => n.type === "button");
      assert.equal(Boolean(boton), reabre);
      if (boton) assert.equal([boton.props.children].flat().join(""), escaner.es["escaner.volverAAbrir"]);
    } finally { s.close(); }
  });
}

test("Entregar igual conserva el mismo canje en la cola real hasta que la puerta permite sincronizarlo una sola vez", async (t) => {
  const { getRepo } = await import("../src/server/repo.ts");
  const { ensureStationCodes } = await import("../src/server/panel.ts");
  const { networkChain } = await import("../src/server/escaner.ts");
  const { ContractError } = await import("../src/server/stellar.ts");
  const qrVerifier = await import("../src/lib/qr-verify.ts");
  const routes = {
    "/api/scan/open": (await import("../src/app/api/scan/open/route.ts")).POST,
    "/api/scan/sync": (await import("../src/app/api/scan/sync/route.ts")).POST,
  };
  const responses = [];
  const transport = async (url, body) => {
    assert.ok(routes[url], `ruta inesperada: ${url}`);
    const response = await routes[url](new Request(`http://localhost${url}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    const reply = { status: response.status, data: await response.json() };
    responses.push(reply);
    assert.equal(reply.status, 200);
    return reply;
  };
  const repo = getRepo();
  const data = await eventoDePrueba(repo);
  const { pass: attendee } = await paseDePrueba(repo, data);
  const codes = await ensureStationCodes(data.event, repo);
  const code = codes.find((c) => c.kind === "benefit").code;
  const gateCode = codes.find((c) => c.kind === "gate").code;
  const qr = await qrImpreso(data.event.id, attendee.id);
  const opened = await transport("/api/scan/open", { code, scannerId: "phone" });
  assert.equal(opened.data.stock, null);
  assert.equal(opened.data.passes[0].checkedInAt, null);

  const admitted = new Set(), redeemed = new Set();
  let attempts = 0, successfulRedemptions = 0;
  t.mock.method(networkChain, "checkIn", async (_contract, account, hooks) => {
    await hooks.onSubmitted?.("gate-tx");
    admitted.add(account);
    return { hash: "gate-tx" };
  });
  t.mock.method(networkChain, "redeem", async (_contract, account, benefit, hooks) => {
    attempts++;
    if (!admitted.has(account)) throw new ContractError("Falta la entrada", 5);
    const key = `${account}:${benefit}`;
    if (redeemed.has(key)) throw new ContractError("Ya canjeado", 6);
    await hooks.onSubmitted?.("redeem-tx");
    redeemed.add(key);
    successfulRedemptions++;
    return { hash: "redeem-tx" };
  });
  t.mock.method(networkChain, "outcome", async () => { throw new Error("No hay transacciones inciertas en esta prueba"); });
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const s = await scanner({ photo: opened.data, code, token: opened.data.session.token, transport, qrVerifier });
  try {
    // Es la implementación real de respaldo, no una cola inventada. No prueba IndexedDB ni recarga del navegador.
    assert.equal(s.queue.persistent, false);
    const verdict = await s.scan(qr);
    assert.equal(verdict.veredicto.reason, "not_checked_in");
    assert.equal(s.requests.filter((r) => r.url.endsWith("open")).length, 1);
    assert.deepEqual(await s.queue.list(data.event.id), []);
    await verdict.onEntregar();
    assert.equal(s.verdict().veredicto.kind, "ok");
    const [queued] = await s.queue.list(data.event.id);
    assert.ok(queued.clientId);
    assert.deepEqual([queued.action, queued.passId, queued.benefitId, queued.qr, queued.status, queued.attempts], ["redeem", attendee.id, data.lunch.id, qr, "pending", 0]);
    const sent = () => s.requests.filter((r) => r.url.endsWith("sync")).flatMap((r) => r.body.items);
    const retry = async (count) => {
      assert.deepEqual(await s.queue.counts(data.event.id), { pending: 1, synced: 0, duplicate: 0, rejected: 0 });
      const entries = await s.queue.listPendingAll();
      assert.equal(entries.length, 1);
      assert.deepEqual([entries[0].clientId, entries[0].attempts, entries[0].lastError, entries[0].txHash], [queued.clientId, count, "NotCheckedIn", null]);
      assert.equal((await s.queue.usage(data.event.id)).get(attendee.id).checkedInAt, null);
      assert.equal((await repo.listCheckInsForPass(attendee.id)).length, 0);
      const rows = await repo.listRedemptionsForPass(attendee.id);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].clientId, queued.clientId);
      assert.ok(!rows[0].synced && !rows[0].duplicate);
      assert.equal(successfulRedemptions, 0);
      assert.equal(attempts, count);
      assert.deepEqual(sent().map((item) => item.clientId), Array(count).fill(queued.clientId));
    };
    await s.fire(s.timers.find((timer) => timer.active));
    await retry(1);
    const periodic = s.intervals.find((timer) => timer.active);
    // Una vuelta prematura no manda otra lectura ni modifica el registro.
    const waiting = await s.queue.list(data.event.id);
    await s.fire(periodic);
    assert.deepEqual(await s.queue.list(data.event.id), waiting);
    assert.equal(sent().length, 1);
    t.mock.timers.tick(10_000);
    await s.fire(periodic);
    await retry(2);

    // La entrada llega por la ruta pública de otro puesto, no cambiando a mano el pase o la cola.
    const gate = await transport("/api/scan/sync", { code: gateCode, snapshot: false, items: [{ clientId: "gate-after-delivery", action: "checkin", passId: attendee.id, benefitId: null, scannedAt: new Date().toISOString(), scannerId: "gate-phone", qr }] });
    assert.equal(gate.data.results[0].status, "synced");
    t.mock.timers.tick(20_000);
    await s.fire(periodic);
    assert.deepEqual(await s.queue.counts(data.event.id), { pending: 0, synced: 1, duplicate: 0, rejected: 0 });
    assert.deepEqual(await s.queue.listPendingAll(), []);
    const [synced] = await s.queue.list(data.event.id);
    assert.deepEqual([synced.clientId, synced.attempts, synced.txHash, synced.lastError], [queued.clientId, 2, "redeem-tx", null]);
    assert.equal(sent().length, 3);
    assert.ok(sent().every((item) => JSON.stringify(item) === JSON.stringify(sent()[0])), "todos los reintentos llevan la misma lectura, no solo el mismo id");
    // La siguiente vuelta no reenvía lo sincronizado; repetir una petición tampoco duplica el canje.
    t.mock.timers.tick(20_000);
    await s.fire(periodic);
    assert.equal(sent().length, 3);
    const replay = await transport("/api/scan/sync", { token: synced.token, snapshot: false, items: [sent()[0]] });
    assert.deepEqual(replay.data.results, [{ clientId: queued.clientId, status: "synced", txHash: "redeem-tx", error: null }]);
    assert.equal(attempts, 3);
    assert.equal(successfulRedemptions, 1);
    const rows = await repo.listRedemptionsForPass(attendee.id);
    assert.equal(rows.length, 1);
    assert.ok(rows[0].synced && !rows[0].duplicate);
    assert.equal(rows[0].clientId, queued.clientId);
    assert.ok(responses.every((reply) => reply.status === 200));
  } finally { s.close(); }
});

test("el aviso accionable conserva el nombre, no vence y el botón no propaga el toque", () => {
  let delivered = 0, closed = 0, stopped = 0;
  const view = componente("components/escaner/Veredicto.tsx", { ...SCENE_PARTS, "@/i18n/client.tsx": i18n });
  const props = { count: { kind: "handed", value: 4 }, veredicto: { kind: "no", reason: "not_checked_in", name: pass.name, passId: pass.id }, puesto: station, timezone: "UTC", onCerrar: () => closed++, onEntregar: () => delivered++ };
  const tree = view.render("Veredicto", props);
  assert.equal(view.timers.filter((t) => t.active).length, 0);
  const name = nodes(tree).find((n) => n.props.className === "esc-veredicto-nombre");
  assert.deepEqual([nodes(name).find((n) => n.type === "b").props.children, name.props.children.at(-1)], ["Ana", " Prueba"], "el que se dice en voz alta, y el resto una sola vez");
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

test("el veredicto del evento de muestra espera su botón, y el teclado no se va a lo que quedó atrás", () => {
  let closed = 0, focused = 0, prevented = 0;
  const view = componente("components/escaner/Veredicto.tsx", { ...SCENE_PARTS, "@/i18n/client.tsx": i18n });
  const tree = view.render("Veredicto", { count: { kind: "inside", value: 9 }, veredicto: { kind: "ok", action: "checkin", name: pass.name, passId: pass.id }, puesto: station, timezone: "UTC", onCerrar: () => closed++, step: "el paso que sigue" });
  assert.equal(view.timers.filter((t) => t.active).length, 0);
  assert.equal(tree.props.onClick, undefined, "un toque suelto no se saltea el paso");
  const only = { focus: () => focused++ };
  const press = (key) => tree.props.onKeyDown({ key, target: only, shiftKey: false, currentTarget: { querySelectorAll: () => [only] }, preventDefault: () => prevented++, stopPropagation() {} });
  press("Tab");
  assert.deepEqual([focused, prevented], [1, 1]);
  press("Escape");
  assert.equal(closed, 1);
});

// #19: la puerta avisa cada entrada a /api/scan/anotar apenas dice "Entró", sin esperar la respuesta. La cola y el
// sync siguen igual, con el mismo clientId (la ruta y el sync de verdad: tests/escaner-anotar.test.mjs).
const gate = () => snapshot({ station: api.GATE_STATION });
const notes = (s) => s.requests.filter((r) => r.url === "/api/scan/anotar");
const until = async (s, ok) => { for (let i = 0; i < 200 && !ok(); i++) { await new Promise((resolve) => setTimeout(resolve, 5)); s.render(); } };

test("la puerta, al leer un QR, muestra Entró sin esperar el aviso a anotar, que lleva la misma lectura que la cola", async () => {
  const s = await scanner({ photo: gate() });
  try {
    const v = await s.scan();
    assert.deepEqual([v.veredicto.kind, v.veredicto.action], ["ok", "checkin"], "el aviso sigue sin contestar y el veredicto ya salió");
    const [entry, ...rest] = await s.queue.list("event");
    assert.equal(rest.length, 0);
    assert.equal(entry.status, "pending");
    assert.deepEqual(notes(s).map((r) => [r.body, r.ms]), [[
      { token: "session", item: { clientId: entry.clientId, action: "checkin", passId: pass.id, benefitId: null, scannedAt: entry.scannedAt, scannerId: "phone", qr: "EXACT-VERIFIED-QR" } },
      anotar.NOTE_TIMEOUT_MS,
    ]]);
    // El sync de siempre sube la misma entrada, con el mismo clientId.
    await s.fire(s.timers.find((timer) => timer.active));
    assert.deepEqual(s.requests.filter((r) => r.url.endsWith("sync")).flatMap((r) => r.body.items).map((i) => i.clientId), [entry.clientId]);
    assert.equal(notes(s).length, 1, "el sync no vuelve a anotar");
  } finally { s.close(); }
});

test("la puerta, al marcar a mano, también avisa a anotar sin esperar, sin QR y marcada como manual", async () => {
  const s = await scanner({ photo: gate() });
  try {
    nodes(s.render()).find((n) => n.type === "Boton" && n.props.children === escaner.es["escaner.puerta.abrir"]).props.onClick();
    await until(s, () => nodes(s.render()).some((n) => n.type === "Manual"));
    nodes(s.render()).find((n) => n.type === "Manual").props.onMarcar({ passId: pass.id, name: pass.name, emailHint: "a***@e***.com", checkedInAt: null, ticket: "General" });
    await until(s, () => s.verdict());
    assert.deepEqual([s.verdict().veredicto.kind, s.verdict().veredicto.via], ["ok", "manual"]);
    const [entry, ...rest] = await s.queue.list("event");
    assert.equal(rest.length, 0);
    assert.deepEqual(notes(s).map((r) => r.body), [
      { token: "session", item: { clientId: entry.clientId, action: "checkin", passId: pass.id, benefitId: null, scannedAt: entry.scannedAt, scannerId: "phone", via: "manual" } },
    ]);
  } finally { s.close(); }
});

test("el QR que manda Luma: la puerta abre la búsqueda por nombre, la mesa dice de quién es ese código, y nada se anota", async () => {
  const luma = "https://luma.com/check-in/evt-abc123?pk=g-abc123";
  const manual = (s) => nodes(s.render()).find((n) => n.type === "Manual")?.props;
  const puerta = await scanner({ photo: gate(), online: false });
  try {
    nodes(puerta.render()).find((n) => n.type === "Camara").props.onLectura(luma);
    await until(puerta, () => manual(puerta));
    assert.equal(manual(puerta).conQrDeLuma, true, "la búsqueda dice por qué se abrió");
    assert.equal(puerta.verdict(), undefined);
    // De ahí se le marca la entrada como a cualquiera que no tiene su credencial a mano.
    manual(puerta).onVolver();
    nodes(puerta.render()).find((n) => n.type === "Boton" && n.props.children === escaner.es["escaner.puerta.abrir"]).props.onClick();
    await until(puerta, () => manual(puerta));
    assert.equal(manual(puerta).conQrDeLuma, false, "abierta con el botón, no habla de Luma");
    assert.deepEqual([puerta.verified, (await puerta.queue.list("event")).length], [[], 0]);
  } finally { puerta.close(); }

  const mesa = await scanner();
  try {
    const { veredicto } = await mesa.scan(luma);
    assert.deepEqual([veredicto.kind, veredicto.reason, veredicto.passId], ["no", "luma", null]);
    assert.deepEqual([mesa.verified, (await mesa.queue.list("event")).length], [[], 0]);
  } finally { mesa.close(); }
});

test("si el aviso a anotar falla, la entrada sigue en la cola y el veredicto no cambia", async () => {
  const s = await scanner({ photo: gate(), noteReply: async () => { throw new Error("sin red"); } });
  try {
    const v = await s.scan();
    assert.equal(v.veredicto.kind, "ok");
    assert.equal(notes(s).length, 1);
    assert.deepEqual(await s.queue.counts("event"), { pending: 1, synced: 0, duplicate: 0, rejected: 0 });
  } finally { s.close(); }
});

for (const [label, options] of [
  ["la puerta sin red", { photo: gate(), online: false }],
  ["una visita al stand", { photo: snapshot({ station: { ...station, kind: "stand" } }) }],
]) {
  test(`no avisa a anotar: ${label}, y la lectura queda en la cola como siempre`, async () => {
    const s = await scanner(options);
    try {
      assert.equal((await s.scan()).veredicto.kind, "ok");
      assert.equal(notes(s).length, 0);
      assert.equal((await s.queue.list("event")).length, 1);
    } finally { s.close(); }
  });
}

// #2: con señal, cuando el veredicto de una mesa es verde, el escáner pregunta a /api/scan/anotar antes de decir
// "Canjeado", con el registro ya armado (el mismo clientId que va a la cola). Ok: sigue; "ya canjeado": amarillo con la
// hora; "no quedan": no corresponde. Sin respuesta en ADMIT_TIMEOUT_MS sigue como hoy y no vuelve a preguntar por
// ADMIT_QUIET_MS. Los tiempos viven en src/lib/escaner-anotar.ts, no en el componente.
const entro = "2026-01-01T09:00:00Z";
const mesa = (passes = [{ ...pass, checkedInAt: entro }], extra = {}) => snapshot({ passes, ...extra });
const asks = (s) => notes(s).filter((r) => r.body.item.action === "redeem");
const porTexto = { importEventKey: () => new Uint8Array(), verifyQrPayloadInBrowser: async (text) => ({ ok: true, passId: text, via: "printed" }) };
const varios = ["AAAAAAAA", "BBBBBBBB", "CCCCCCCC"].map((id, i) => ({ ...pass, id, name: `Persona ${i}`, checkedInAt: entro }));

test("la mesa con señal pregunta antes de decir Canjeado, con el registro ya armado: ok, y a la cola con el mismo clientId", async () => {
  let enColaAlPreguntar = null;
  const s = await scanner({
    photo: mesa(),
    noteReply: async (url, body, queue) => { enColaAlPreguntar = (await queue.list("event")).length; return { status: 200, data: { clientId: body.item.clientId, status: "noted", error: null } }; },
  });
  try {
    const v = await s.scan();
    assert.deepEqual([v.veredicto.kind, v.veredicto.action], ["ok", "redeem"]);
    assert.equal(enColaAlPreguntar, 0, "pregunta antes de guardar");
    const [entry, ...rest] = await s.queue.list("event");
    assert.equal(rest.length, 0);
    assert.deepEqual(asks(s).map((r) => [r.body, r.ms]), [[
      { token: "session", item: { clientId: entry.clientId, action: "redeem", passId: pass.id, benefitId: station.id, scannedAt: entry.scannedAt, scannerId: "phone", qr: "EXACT-VERIFIED-QR" } },
      anotar.ADMIT_TIMEOUT_MS,
    ]]);
    assert.ok(anotar.ADMIT_TIMEOUT_MS >= 2000 && anotar.ADMIT_TIMEOUT_MS <= 3000, "dos o tres segundos");
    assert.ok(anotar.ADMIT_QUIET_MS >= 15_000 && anotar.ADMIT_QUIET_MS <= 25_000, "unos 20 segundos");
    // El sync de siempre sube esa misma lectura, sin volver a preguntar.
    await s.fire(s.timers.find((timer) => timer.active));
    assert.deepEqual(s.requests.filter((r) => r.url.endsWith("sync")).flatMap((r) => r.body.items).map((i) => i.clientId), [entry.clientId]);
    assert.equal(asks(s).length, 1);
  } finally { s.close(); }
});

test("si el servidor contesta \"ya canjeado\", muestra Ya canjeado con su hora y no guarda nada", async () => {
  const at = "2026-01-01T12:34:00.000Z";
  const s = await scanner({ photo: mesa(), noteReply: async (url, body) => ({ status: 200, data: { clientId: body.item.clientId, status: "already", error: null, at } }) });
  try {
    const v = await s.scan();
    assert.deepEqual([v.veredicto.kind, v.veredicto.action, v.veredicto.at, v.veredicto.passId, v.veredicto.name, v.veredicto.via], ["already", "redeem", at, pass.id, pass.name, "printed"]);
    assert.equal(v.onEntregar, undefined);
    assert.equal(asks(s).length, 1);
    assert.deepEqual(await s.queue.counts("event"), { pending: 0, synced: 0, duplicate: 0, rejected: 0 });
  } finally { s.close(); }
});

test("si el servidor contesta \"no quedan\", no corresponde y no guarda nada", async () => {
  const s = await scanner({ photo: mesa(undefined, { stock: { total: 5, left: 3 } }), noteReply: async (url, body) => ({ status: 200, data: { clientId: body.item.clientId, status: "sold_out", error: null } }) });
  try {
    const v = await s.scan();
    assert.deepEqual([v.veredicto.kind, v.veredicto.reason, v.veredicto.passId, v.veredicto.name], ["no", "sold_out", pass.id, pass.name]);
    assert.equal(asks(s).length, 1);
    assert.deepEqual(await s.queue.counts("event"), { pending: 0, synced: 0, duplicate: 0, rejected: 0 });
  } finally { s.close(); }
});

for (const [label, noteReply] of [
  ["sin respuesta a tiempo", () => new Promise(() => {})],
  ["un error de red", async () => { throw new Error("sin red"); }],
]) {
  test(`con ${label}, sigue como hoy (Canjeado y a la cola) y no vuelve a preguntar por unos 20 segundos`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const s = await scanner({ photo: mesa(varios), qrVerifier: porTexto, noteReply, anotarLib: { ...anotar, consultaDeCanje: () => anotar.consultaDeCanje({ timeoutMs: 30 }) } });
    try {
      const first = await s.scan("AAAAAAAA");
      assert.equal(first.veredicto.kind, "ok");
      first.onCerrar();
      assert.equal(asks(s).length, 1);
      t.mock.timers.tick(anotar.ADMIT_QUIET_MS - 1000);
      const second = await s.scan("BBBBBBBB");
      assert.equal(second.veredicto.kind, "ok");
      second.onCerrar();
      assert.equal(asks(s).length, 1, "no vuelve a preguntar mientras dura el silencio");
      t.mock.timers.tick(1000);
      const third = await s.scan("CCCCCCCC");
      assert.equal(third.veredicto.kind, "ok");
      assert.equal(asks(s).length, 2, "pasados unos 20 segundos, pregunta de nuevo");
      assert.deepEqual((await s.queue.list("event")).map((e) => [e.passId, e.action, e.status]).sort(), [["AAAAAAAA", "redeem", "pending"], ["BBBBBBBB", "redeem", "pending"], ["CCCCCCCC", "redeem", "pending"]]);
      assert.deepEqual(asks(s).map((r) => r.body.item.passId), ["AAAAAAAA", "CCCCCCCC"]);
    } finally { s.close(); }
  });
}

test("una respuesta que no decide (rechazado, reintentar, otro estado HTTP) sigue como hoy y no frena la próxima pregunta", async () => {
  const replies = [
    (body) => ({ status: 200, data: { clientId: body.item.clientId, status: "rejected", error: "x" } }),
    (body) => ({ status: 200, data: { clientId: body.item.clientId, status: "retry", error: "x" } }),
    () => ({ status: 503, data: { error: "unavailable" } }),
  ];
  const s = await scanner({ photo: mesa(varios), qrVerifier: porTexto, noteReply: async (url, body) => replies.shift()(body) });
  try {
    for (const id of ["AAAAAAAA", "BBBBBBBB", "CCCCCCCC"]) {
      const v = await s.scan(id);
      assert.equal(v.veredicto.kind, "ok", id);
      v.onCerrar();
    }
    assert.equal(asks(s).length, 3);
    assert.equal((await s.queue.list("event")).length, 3);
  } finally { s.close(); }
});

test("mesa compartida sin señal: el selector conserva las bajas y guarda la opción bajo el id de mesa", async () => {
  const id = "mesa:comidas";
  const baja = "BBBBBBBB";
  const options = [station, { id: "lunch", name: "Almuerzo", food: true }];
  const photo = snapshot({
    station: { id, kind: "mesa", name: "Patio", options, revoked: [api.revocationTag(id, baja)] },
    passes: [{ ...pass, benefits: options.map((o) => o.id), checkedInAt: entro }],
  });
  const s = await scanner({ photo, online: false, qrVerifier: porTexto });
  try {
    nodes(s.render()).find((n) => n.props.id === "esc-mesa-opcion" && n.type === "select").props.onChange({ target: { value: "lunch" } });
    const rechazo = await s.scan(baja);
    assert.equal(rechazo.veredicto.reason, "revoked");
    assert.equal(rechazo.onEntregar, undefined);
    assert.deepEqual(await s.queue.list("event"), []);
    rechazo.onCerrar();
    assert.equal((await s.scan(pass.id)).veredicto.kind, "ok");
    const [entry] = await s.queue.list("event");
    assert.deepEqual([entry.stationId, entry.benefitId, entry.token], [id, "lunch", "session"]);
  } finally { s.close(); }
});

test("sin señal la mesa no pregunta: Canjeado y a la cola, como hoy", async () => {
  const s = await scanner({ photo: mesa(), online: false });
  try {
    assert.equal((await s.scan()).veredicto.kind, "ok");
    assert.equal(notes(s).length, 0);
    assert.equal((await s.queue.list("event")).length, 1);
  } finally { s.close(); }
});

test("un veredicto que no es verde en la mesa no pregunta: ya canjeado por este celular, o sin la entrada", async () => {
  const s = await scanner({ photo: mesa() });
  try {
    (await s.scan()).onCerrar();
    assert.equal(asks(s).length, 1);
    const again = await s.typed("ANOTHER-QR-SAME-PASS");
    assert.equal(again.veredicto.kind, "already");
    assert.equal(asks(s).length, 1);
  } finally { s.close(); }
});

// Sacar a un celular del puesto (#53): con el componente real, después de session_revoked no se entrega nada más.
const SACADO = { status: 401, data: { error: "session_revoked" } };
const pasada = async (s) => { for (let i = 0; i < 4; i++) { s.render(); await tick(); await tick(); } };
const seguro = async (s) => {
  const tree = nodes(s.render());
  assert.equal(tree.some((n) => n.type === "Camara"), false, "sin cámara");
  assert.equal(tree.some((n) => n.type === "Veredicto"), false, "sin veredicto en pantalla");
  assert.ok(tree.some((n) => n.type === "Campo" && n.props.id === "esc-codigo"), "la pantalla del código");
  assert.ok(JSON.stringify(tree.find((n) => n.type === "Aviso")).includes(escaner.es["escaner.sacadoDelPuesto"]));
  assert.equal(await s.queue.getSession(), null, "la lista de personas se borró");
};

test("si la sincronización dice que lo sacaron, el puesto se corta: una lectura que la cámara ya tenía no entrega ni anota nada", async () => {
  let sacado = false;
  const llegada = { ...pass, checkedInAt: new Date().toISOString() };
  const photo = snapshot({ passes: [llegada] });
  const s = await scanner({
    photo,
    transport: (url, body) => sacado ? SACADO : { status: 200, data: { results: (body.items ?? []).map((i) => ({ clientId: i.clientId, status: "retry", error: "x", txHash: null })), snapshot: null } },
  });
  try {
    await s.queue.add(colaLib.nuevaEntrada({ eventId: "event", stationId: station.id, code: "MESAMESAMESA", token: "session", action: "redeem", passId: "CCCCCCCC", benefitId: station.id, scannerId: "phone", qr: "Q" }));
    const camara = nodes(s.render()).find((n) => n.type === "Camara").props;
    sacado = true;
    await s.fire(s.intervals.find((t) => t.active));
    await seguro(s);
    assert.ok(JSON.stringify(nodes(s.render()).find((n) => n.type === "Aviso")).includes("Sin mandar todavía"), "dice que quedó algo sin mandar");
    camara.onLectura("OTRO-QR");
    await pasada(s);
    assert.deepEqual((await s.queue.listPendingAll()).map((e) => e.passId), ["CCCCCCCC"], "la cola quedó como estaba");
    await seguro(s);
  } finally { s.close(); }
});

test("si la pregunta antes de Canjeado dice que lo sacaron, no hay verde ni se guarda el canje", async () => {
  const photo = snapshot({ passes: [{ ...pass, checkedInAt: new Date().toISOString() }] });
  const s = await scanner({ photo, noteReply: async () => SACADO });
  try {
    nodes(s.render()).find((n) => n.type === "Camara").props.onLectura("QR");
    await pasada(s);
    await seguro(s);
    assert.deepEqual(await s.queue.list("event"), []);
  } finally { s.close(); }
});

test("lo pendiente de un puesto del que lo sacaron espera, aunque este celular tenga abierto otro", async () => {
  const s = await scanner({
    transport: (url, body) => body.token === "ficha-puerta" ? SACADO : { status: 200, data: { results: [], snapshot: null } },
  });
  try {
    await s.queue.add(colaLib.nuevaEntrada({ eventId: "event", stationId: "gate", code: "PUERTAPUERTA", token: "ficha-puerta", action: "checkin", passId: "CCCCCCCC", benefitId: null, scannerId: "phone", qr: "Q" }));
    await s.fire(s.intervals.find((t) => t.active));
    assert.ok(s.requests.some((r) => r.body.token === "ficha-puerta"), "se intentó mandar");
    assert.equal((await s.queue.listPendingAll()).length, 1, "sigue pendiente, no rechazada");
    assert.ok(nodes(s.render()).some((n) => n.type === "Camara"), "la mesa abierta sigue");
  } finally { s.close(); }
});


test("entre las dos ediciones de la mesa, dos celulares en otro puesto suben cada comida una sola vez", async (t) => {
  const { getRepo } = await import("../src/server/repo.ts");
  const { ensureStationCodes, regenerateStationCode } = await import("../src/server/panel.ts");
  const { networkChain } = await import("../src/server/escaner.ts");
  const open = (await import("../src/app/api/scan/open/route.ts")).POST;
  const sync = (await import("../src/app/api/scan/sync/route.ts")).POST;
  const replies = [];
  const transport = async (url, body) => {
    const route = url.endsWith("open") ? open : sync;
    const response = await route(new Request(`http://localhost${url}`, { method: "POST", body: JSON.stringify(body) }));
    const reply = { status: response.status, data: await response.json() };
    if (body.items?.length) replies.push(reply);
    return reply;
  };
  const repo = getRepo();
  const d = await eventoDePrueba(repo, { beneficio: false });
  const meals = [];
  for (const name of ["Desayuno", "Almuerzo"]) {
    const meal = await repo.createBenefit({ eventId: d.event.id, name, kind: "lunch", station: "Patio" });
    await repo.linkBenefit(d.ticket.id, meal.id, meals.length);
    meals.push(meal);
  }
  const { pass } = await paseDePrueba(repo, d);
  await repo.updatePass(pass.id, { checkedInAt: new Date().toISOString() });
  const qr = await qrImpreso(d.event.id, pass.id);
  const codes = await ensureStationCodes(d.event, repo);
  const table = codes.find((c) => c.kind === "mesa").code;
  const gateCode = codes.find((c) => c.kind === "gate").code;
  const redeem = t.mock.method(networkChain, "redeem", async (_contract, _account, benefit, hooks) => {
    await hooks.onSubmitted?.(`tx-${benefit}`);
    return { hash: `tx-${benefit}` };
  });
  const phones = [];
  const fire = (s) => s.fire(s.intervals.find((timer) => timer.active));
  try {
    for (const meal of meals) {
      const scannerId = `phone-${meal.id}`;
      const { data: photo } = await transport("/api/scan/open", { code: table, scannerId });
      const { data: door } = await transport("/api/scan/open", { code: gateCode, scannerId });
      const s = await scanner({ photo: door, code: gateCode, token: door.session.token, transport });
      phones.push(s);
      await s.queue.add(colaLib.nuevaEntrada({ eventId: d.event.id, stationId: photo.station.id, code: table, token: photo.session.token, scannerId, passId: pass.id, action: "redeem", benefitId: meal.id, qr }));
    }
    await repo.updateBenefit(meals[0].id, { station: "Jardín" });
    for (const s of phones) await fire(s);
    for (const s of phones) assert.equal((await s.queue.listPendingAll()).length, 0);
    assert.deepEqual(replies.map(({ status, data }) => [status, data.tableChanged, data.snapshot]), Array(2).fill([200, true, null]));
    assert.equal(redeem.mock.callCount(), 2);
    assert.equal((await repo.listRedemptions(d.event.id)).length, 2);
    await repo.updateBenefit(meals[1].id, { station: "Jardín" });
    for (const s of phones) {
      await fire(s);
      await fire(s);
      assert.deepEqual((await s.queue.list(d.event.id)).map((e) => e.status), ["synced"]);
    }
    assert.equal(redeem.mock.callCount(), 2);
    assert.deepEqual((await repo.listRedemptions(d.event.id)).map((r) => r.benefitId).sort(), meals.map((b) => b.id).sort());
    // Un código sustituido de verdad no está reagrupándose.
    await regenerateStationCode(d.event, table, repo);
    const [old] = await phones[0].queue.list(d.event.id);
    await phones[0].queue.add(colaLib.nuevaEntrada({ ...old, passId: "CCCCCCCC" }));
    await fire(phones[0]);
    assert.equal(replies.at(-1).data.error, "wrong_code");
    assert.equal((await phones[0].queue.list(d.event.id)).find((e) => e.passId === "CCCCCCCC").status, "rejected");
  } finally {
    for (const s of phones.reverse()) s.close();
  }
});

const sharedPhoto = () => snapshot({
  event: { id: "event", timezone: "America/La_Paz" },
  station: { id: "mesa:food", kind: "mesa", name: "Patio", options: [station, { id: "day2", name: "Desayuno" }] },
  passes: [{ ...pass, checkedInAt: entro, benefits: [station.id, "day2"] }],
});
const selectMeal = (s) => nodes(s.render()).find((n) => n.type === "select").props;
const camera = (s) => nodes(s.render()).find((n) => n.type === "Camara")?.props;

test("día local: recuerda al reabrir, al cambiar de día frena cámara y texto hasta elegir", async (t) => {
  const saved = new Map();
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: k => saved.get(k), setItem: (k,v) => saved.set(k,v) } });
  t.after(() => old ? Object.defineProperty(globalThis, "localStorage", old) : delete globalThis.localStorage);
  let now = Date.parse("2026-12-10T23:30:00Z");
  t.mock.method(Date, "now", () => now);
  const open = () => scanner({ photo: sharedPhoto(), online: false });
  let s = await open();
  try {
    selectMeal(s).onChange({ target: { value: "day2" } });
    s.close();
    now += 3600000;
    s = await open();
    assert.equal(selectMeal(s).value, "day2", "medianoche UTC no es medianoche en La Paz");
    const read = camera(s).onLectura;
    now += 4 * 3600000;
    read("QR");
    await tick();
    assert.deepEqual(s.verified, []);
    assert.equal(selectMeal(s).value, "");
    s.close();
    s = await open();
    assert.equal(selectMeal(s).value, "");
    assert.ok(!camera(s)?.activa);
    nodes(s.render()).find(n => n.type === "Boton" && n.props.children === escaner.es["escaner.escribir"]).props.onClick();
    nodes(s.render()).find(n => n.props.id === "esc-credencial").props.onChange({ target: { value: "QR" } });
    nodes(s.render()).find(n => n.type === "form").props.onSubmit({ preventDefault() {}, currentTarget: { querySelector: () => null } });
    await tick();
    assert.deepEqual(s.verified, []);
    assert.deepEqual(await s.queue.list("event"), []);
    selectMeal(s).onChange({ target: { value: "day2" } });
    assert.equal(selectMeal(s).value, "day2");
    s.close();
    s = await open();
    assert.equal((await s.scan()).veredicto.kind, "ok");
    const [entry] = await s.queue.list("event");
    assert.equal(entry.benefitId, "day2");
    assert.deepEqual(entry.mesaIds, [station.id, "day2"]);
  } finally { s.close(); }
});

for (const source of ["sync", "anotar"]) test(`mesa cambiada por ${source}: avisa y no da verde`, async () => {
  const s = await scanner({ photo: sharedPhoto(),
    transport: async () => ({ status: 200, data: { results: [], snapshot: null, tableChanged: source === "sync" } }),
    noteReply: async () => ({ status: 409, data: { error: "table_regrouping" } }),
  });
  try {
    camera(s)?.onLectura("QR");
    await tick();
    assert.ok(nodes(s.render()).some(n => n.props.children === "La mesa cambió, pedí el código nuevo"));
    assert.ok(!camera(s)?.activa);
    const saved = await s.queue.getSession();
    assert.equal(saved.snapshot.station.tableChanged, true);
    assert.deepEqual(saved.snapshot.passes, []);
    assert.equal(s.verdict(), undefined);
    assert.deepEqual(await s.queue.list("event"), []);
  } finally { s.close(); }
});

for (const [source, error, notice] of [
  ["anotar", "wrong_code", "escaner.puestoCerrado"],
  ["anotar", "session_expired", "escaner.sesionVencida"],
  ["anotar", "expired", "escaner.codigoVencido"],
  ["sync", "wrong_code", "escaner.puestoCerrado"],
  ["open", "wrong_code", "escaner.puestoCerrado"],
]) test(`401 ${error} en ${source}: sin verde ni lectura nueva, conserva la cola y detiene la cámara`, async () => {
  const photo = sharedPhoto();
  if (source === "open") photo.passes[0].checkedInAt = null;
  const denied = { status: 401, data: { error } };
  let changed = false;
  const s = await scanner({ photo, noteReply: async () => denied,
    transport: async url => changed && url.endsWith(source) ? denied : { status: 200, data: { results: [], snapshot: null } },
  });
  try {
    const before = colaLib.nuevaEntrada({ eventId: "event", stationId: photo.station.id, code: "MESAMESAMESA", token: "session", scannerId: "phone", passId: "BBBBBBBB", action: "redeem", benefitId: station.id, qr: "ANTERIOR" });
    await s.queue.add(before);
    changed = true;
    const read = camera(s).onLectura;
    if (source === "sync") await s.fire(s.intervals.find(timer => timer.active));
    else read("QR");
    await tick();
    await tick();
    assert.equal(s.verdict(), undefined);
    assert.deepEqual(await s.queue.list("event"), [before]);
    assert.ok(nodes(s.render()).some(n => n.type === "Aviso" && [n.props.children].flat().includes(escaner.es[notice])));
    assert.ok(!camera(s)?.activa);
    assert.equal(await s.queue.getSession(), null, "no vuelve a leer al recargar sin red");
    const count = s.verified.length;
    read("OTRO");
    await tick();
    assert.equal(s.verified.length, count);
    assert.deepEqual(await s.queue.list("event"), [before]);
  } finally { s.close(); }
});

test("la foto B que incorpora un pase autoriza su lectura: al pasar a puerta suben A y B por separado tras cambiar la mesa", async (t) => {
  const { getRepo } = await import("../src/server/repo.ts");
  const { ensureStationCodes } = await import("../src/server/panel.ts");
  const { networkChain } = await import("../src/server/escaner.ts");
  const qrVerifier = await import("../src/lib/qr-verify.ts");
  const routes = {
    "/api/scan/open": (await import("../src/app/api/scan/open/route.ts")).POST,
    "/api/scan/sync": (await import("../src/app/api/scan/sync/route.ts")).POST,
  };
  const transport = async (url, body) => {
    const response = await routes[url](new Request(`http://localhost${url}`, { method: "POST", body: JSON.stringify(body) }));
    return { status: response.status, data: await response.json() };
  };
  const repo = getRepo();
  const d = await eventoDePrueba(repo, { beneficio: false });
  const meals = [];
  for (const name of ["Desayuno", "Almuerzo"]) {
    const meal = await repo.createBenefit({ eventId: d.event.id, name, kind: "lunch", station: "Patio" });
    await repo.linkBenefit(d.ticket.id, meal.id, meals.length);
    meals.push(meal);
  }
  const issue = async () => {
    const { pass } = await paseDePrueba(repo, d);
    await repo.updatePass(pass.id, { checkedInAt: new Date().toISOString() });
    return { id: pass.id, qr: await qrImpreso(d.event.id, pass.id) };
  };
  const codes = await ensureStationCodes(d.event, repo);
  const code = codes.find(c => c.kind === "mesa").code;
  const gateCode = codes.find(c => c.kind === "gate").code;
  const a = await issue();
  const { data: photo } = await transport("/api/scan/open", { code, scannerId: "phone" });
  const tokenA = photo.session.token;
  const redeem = t.mock.method(networkChain, "redeem", async (_contract, account, _benefit, hooks) => {
    await hooks.onSubmitted?.(`tx-${account}`);
    return { hash: `tx-${account}` };
  });
  const s = await scanner({ photo, code, token: tokenA, transport, qrVerifier,
    noteReply: async (_url, body) => {
      if (body.item.passId === a.id) return { status: 503, data: null };
      throw new Error("sin red al anotar");
    },
  });
  let tokenB, b;
  try {
    const first = await s.scan(a.qr);
    assert.equal(first.veredicto.kind, "ok");
    first.onCerrar();
    b = await issue();
    assert.equal((await s.scan(b.qr)).veredicto.kind, "ok");
    tokenB = (await s.queue.getSession()).token;
    assert.notEqual(tokenB, tokenA);
    assert.equal((await s.queue.listPendingAll()).length, 2);
  } finally { s.close(); }
  await repo.updateBenefit(meals[0].id, { station: "Jardín" });
  await ensureStationCodes(d.event, repo);
  const { data: door } = await transport("/api/scan/open", { code: gateCode, scannerId: "phone" });
  const gate = await scanner({ savedQueue: s.queue, photo: door, code: gateCode, token: door.session.token, transport });
  try {
    // Entre los dos lotes la ruta ya terminó, pero el componente todavía actualiza la cola.
    for (let i = 0; i < 200 && (await gate.queue.listPendingAll()).length; i++) await new Promise(resolve => setTimeout(resolve, 10));
    const entries = await gate.queue.list(d.event.id);
    assert.deepEqual(entries.map(e => e.status), ["synced", "synced"]);
    assert.equal(asks(s).at(-1).body.token, tokenB);
    const sent = gate.requests.filter(r => r.body.items?.length);
    assert.deepEqual(sent.map(r => [r.body.token, r.body.items.map(i => i.passId)]), [[tokenA, [a.id]], [tokenB, [b.id]]]);
    assert.deepEqual((await repo.listRedemptions(d.event.id)).map(r => r.passId).sort(), [a.id, b.id].sort());
    assert.equal(redeem.mock.callCount(), 2);
  } finally { gate.close(); }
});

test("al reabrir la misma mesa, solo se recuperan de una ficha vencida los canjes que la nueva foto autoriza", async () => {
  const photo = sharedPhoto();
  const s = await scanner({ photo, transport: async (_url, body) => body.token === "anterior"
    ? { status: 401, data: { error: "session_expired" } }
    : { status: 200, data: { results: body.items.map(({ clientId }) => ({ clientId, status: "synced", txHash: "tx", error: null })), snapshot: photo } },
  });
  try {
    for (const passId of [pass.id, "BBBBBBBB"]) {
      const entry = colaLib.nuevaEntrada({ eventId: "event", stationId: photo.station.id, code: "MESAMESAMESA", token: "anterior", scannerId: "phone", passId, action: "redeem", benefitId: station.id, qr: "QR" });
      await s.queue.add({ ...entry, mesaIds: photo.station.options.map(o => o.id) });
    }
    const periodic = s.intervals.find(timer => timer.active);
    await s.fire(periodic);
    await s.fire(periodic);
    const entries = await s.queue.list("event");
    assert.deepEqual(entries.map(e => [e.passId, e.token, e.status]), [[pass.id, "session", "synced"], ["BBBBBBBB", "anterior", "pending"]]);
  } finally { s.close(); }
});
