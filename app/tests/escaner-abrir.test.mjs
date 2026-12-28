// Abrir un puesto desde un enlace: mientras el servidor contesta se ve la aguja buscando, y nunca el código ni el formulario. Y qué
// puesto queda cuando en ese celular ya había otro. El escáner de verdad, sin cámara ni red.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SCENE_PARTS, componente, nodes } from "./lib/componente.mjs";
import * as colaLib from "../src/lib/cola.ts";
import { GATE_STATION } from "../src/lib/escaner-api.ts";
import { escaner } from "../src/i18n/escaner.ts";

const [GATE, TABLE, OTHER] = ["PUERTAPUERTA", "MESAMESAMESA", "OTRAOTRAOTRA"];
const event = (id) => ({ id, slug: id, name: id, startsAt: new Date().toISOString(), endsAt: null, timezone: "UTC", place: null });
const sampleStations = [{ code: GATE, benefitId: null, name: "" }, { code: TABLE, benefitId: "polera", name: "Polera" }];
const photo = (id, more = {}) => ({ event: event(id), station: GATE_STATION, passes: [], publicKey: "test", generatedAt: new Date().toISOString(), stock: null, ...more });
const sample = (id) => photo(id, { sampleStations });

/**
 * El escáner con el código del enlace, y lo que ya estaba abierto en ese celular (`saved`, con `savedCode`). El servidor contesta recién
 * con `answer`. `from`: la credencial de la que sale el enlace. `reopenPass`: volver a abrirla.
 */
async function openScanner({ link = GATE, from = null, saved = null, savedCode = OTHER, reopenPass = async () => {} } = {}) {
  const queue = await colaLib.abrirCola();
  if (saved) await queue.saveSession({ code: savedCode, token: "ficha", scannerId: "phone", snapshot: saved, savedAt: saved.generatedAt, clockOffsetMs: 0 });
  const before = Object.fromEntries(["navigator", "window", "location", "history"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const set = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  set("navigator", { onLine: true });
  set("window", { addEventListener() {}, removeEventListener() {} });
  set("location", { hash: "", pathname: "/scan", search: "" });
  set("history", { state: null, replaceState() {} });
  let answer, answered;
  const wait = () => (answered = new Promise((resolve) => (answer = resolve)));
  wait();
  const asked = [];
  const view = componente("components/escaner/Escaner.tsx", {
    ...SCENE_PARTS,
    "@/components/ui.tsx": { Aviso: "Aviso", Boton: "Boton", Campo: "Campo", Chip: "Chip" },
    "@/i18n/client.tsx": { useT: () => (key) => escaner.es[key] ?? key, useLang: () => "es" },
    "@/lib/cola.ts": { ...colaLib, abrirCola: async () => queue },
    "@/lib/escaner-dispositivo.ts": { consumirCodigoFragmento: () => link && { code: link, from }, mantenerPantalla: () => () => {}, mientrasVisible: () => () => {}, urlsRecursosSeguros: (urls) => [...urls] },
    "@/lib/ed25519.ts": { prepararRespaldoEd25519: async () => true },
    "@/lib/reloj.ts": { measureClockOffset: async () => 0 },
    "@/lib/qr-verify.ts": { importEventKey: () => new Uint8Array() },
    "@/lib/http.ts": {
      postJson: async (url, body) => {
        if (!url.endsWith("open")) return { status: 200, data: { results: [], snapshot: null } };
        asked.push(body.code);
        return answered;
      },
    },
    "./Camara.tsx": { Camara: "Camara" }, "./Manual.tsx": { Manual: "Manual" }, "./Veredicto.tsx": { Veredicto: "Veredicto" },
    "./SampleScan.tsx": { SampleScan: "SampleScan", SampleMove: "SampleMove", reopenPass },
  });
  const drawn = () => nodes(view.render("Escaner"));
  const settle = async () => {
    for (let i = 0; i < 12; i++) { drawn(); await new Promise((resolve) => setTimeout(resolve, 2)); }
    return drawn();
  };
  return {
    queue, asked, settle,
    answer: async (status, data) => { answer({ status, data }); wait(); return settle(); },
    close() {
      view.dispose();
      for (const [name, descriptor] of Object.entries(before)) if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    },
  };
}
const has = (drawn, type) => drawn.some((n) => n.type === type);
const isSearching = (drawn) => drawn.some((n) => n.type === "Dial" && n.props.needle === "search");

test("con el código en el enlace se pasa de la aguja a la mira: ni el formulario ni el código aparecen en el medio", async () => {
  const s = await openScanner();
  try {
    const waiting = await s.settle();
    assert.deepEqual(s.asked, [GATE], "se pide una sola vez");
    assert.ok(isSearching(waiting));
    assert.equal(has(waiting, "Campo") || has(waiting, "form") || JSON.stringify(waiting).includes(GATE), false);
    const open = await s.answer(200, { ...sample("muestra"), session: { token: "nueva" } });
    assert.deepEqual([isSearching(open), has(open, "Campo"), has(open, "SampleScan")], [false, false, true]);
  } finally { s.close(); }
});

test("en una sola pestaña, la mira aparece con la credencial ya abierta: mientras tanto la aguja busca, y la cámara no se prende", async () => {
  let isReopened;
  const asked = [];
  const s = await openScanner({ reopenPass: (eventId) => (asked.push(eventId), new Promise((resolve) => (isReopened = resolve))) });
  try {
    await s.settle();
    const waiting = await s.answer(200, { ...sample("muestra"), session: { token: "nueva" } });
    assert.deepEqual([asked, isSearching(waiting), has(waiting, "SampleScan"), has(waiting, "Camara")], [["muestra"], true, false, false]);
    isReopened();
    const open = await s.settle();
    assert.deepEqual([isSearching(open), has(open, "SampleScan"), has(open, "Camara")], [false, true, false]);
  } finally { s.close(); }
});

test("el enlace dice de qué credencial sale: la toma el primer puesto que se abre, y al pasar a la mesa ya se sabe", async () => {
  const from = { passId: "ABCDEFGH", accessKey: "clave" };
  const asked = [];
  const s = await openScanner({ from, reopenPass: async (...args) => void asked.push(args) });
  try {
    await s.settle();
    // Con la red lenta el primer intento se corta, y la persona toca Abrir: sigue siendo la misma credencial.
    const failed = await s.answer(503, null);
    assert.deepEqual(asked, []);
    failed.find((n) => n.type === "OpenStation" || n.props?.onOpen)?.props.onOpen();
    const open = await s.answer(200, { ...sample("muestra"), session: { token: "nueva" } });
    assert.deepEqual(asked, [["muestra", { ...from, by: "door" }]]);
    open.find((n) => n.type === "SampleMove").props.onStation({ code: TABLE });
    await s.answer(200, { ...sample("muestra"), station: { id: "polera", kind: "benefit", name: "Polera" }, session: { token: "otra" } });
    assert.deepEqual(asked.at(-1), ["muestra", null]);
  } finally { s.close(); }
});

test("si ese puesto ya había quedado abierto en el celular, igual se lee la credencial de la que sale el enlace", async () => {
  const from = { passId: "ABCDEFGH", accessKey: "clave" };
  const asked = [];
  const s = await openScanner({ from, saved: sample("muestra"), savedCode: GATE, reopenPass: async (...args) => void asked.push(args) });
  try {
    await s.settle();
    assert.deepEqual([s.asked, asked], [[], [["muestra", { ...from, by: "door" }]]]);
  } finally { s.close(); }
});

test("si el código del enlace no abre, recién ahí aparece para corregirlo, con el motivo", async () => {
  const s = await openScanner();
  try {
    await s.settle();
    const drawn = await s.answer(401, { error: "wrong_code" });
    const field = drawn.find((n) => n.type === "Campo");
    assert.deepEqual([field.props.value, field.props.error], [GATE, escaner.es["escaner.codigoMal"]]);
    assert.equal(isSearching(drawn), false);
  } finally { s.close(); }
});

test("el enlace manda sobre un puesto de muestra que quedó abierto, aunque sea de otro evento", async () => {
  const s = await openScanner({ saved: sample("la-otra-muestra") });
  try {
    await s.settle();
    await s.answer(200, { ...sample("muestra"), session: { token: "nueva" } });
    assert.deepEqual(s.asked, [GATE]);
    assert.equal((await s.queue.getSession()).snapshot.event.id, "muestra");
  } finally { s.close(); }
});

test("en un evento de verdad, un enlace no reemplaza el puesto que ya estaba abierto", async () => {
  const s = await openScanner({ saved: photo("feria") });
  try {
    const drawn = await s.settle();
    assert.deepEqual([s.asked, has(drawn, "Camara")], [[], true]);
    assert.equal((await s.queue.getSession()).snapshot.event.id, "feria");
  } finally { s.close(); }
});

test("en el de muestra, si la cámara no abre se vuelve a la credencial que ya estaba en la mira, y quien insiste para escribir un código también puede volver", async () => {
  const s = await openScanner({ link: null, saved: sample("muestra") });
  const tap = async (key) => ((await s.settle()).find((n) => n.type === "Boton" && n.props.children === (escaner.es[key] ?? key)).props.onClick(), s.settle());
  try {
    const camera = (await tap("escaner.usarCamara")).find((n) => n.type === "Camara");
    camera.props.onError("sinCamara");
    const failed = await s.settle();
    assert.deepEqual([has(failed, "SampleScan"), has(failed, "Camara"), has(failed, "Campo")], [true, false, false]);
    assert.ok(failed.some((n) => n.type === "Aviso" && n.props.children === escaner.es["escaner.sinCamara"]), "y lo dice");

    assert.ok(has(await tap("escaner.usarCamara"), "Campo"));
    assert.ok(has(await tap("muestra.escaner.leer"), "SampleScan"));
  } finally { s.close(); }
});

test("al volver a la credencial, el celular suelta el puesto de muestra: el próximo que se abra puede ser el propio", async () => {
  const s = await openScanner({ link: null, saved: sample("muestra") });
  try {
    const move = (await s.settle()).find((n) => n.type === "SampleMove");
    await move.props.onLeave();
    assert.equal(await s.queue.getSession(), null);
  } finally { s.close(); }
});
