// El gesto de votar con la lógica de verdad (components/voto/useVoto.ts), sin red ni navegador: en el evento de muestra la app anota
// a la persona sola y sigue con el voto que eligió; en uno de verdad anotarse y votar siguen separados. Y si no se sabe si un voto
// llegó, el que se manda de nuevo es el mismo.
import assert from "node:assert/strict";
import { test } from "node:test";
import { componente } from "./lib/componente.mjs";

const CONTRACT = "CDSXJR7MBV3ZLHLQPVTWZYVVP3CNABMGO6RRPLSI2KVFSJ2UX4SUD7DP";
const tick = () => new Promise((resolve) => setImmediate(resolve));
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };

/** Una persona frente a la votación. `answers`: lo que dice la red con cada voto, en orden. */
async function voter({ isSample, enrollAnswer = { ok: true }, enrollAnswers, answers = ["ok"], afterVote = {}, focused = () => {} }) {
  const calls = [];
  const saved = new Map();
  const oldWindow = globalThis.window, oldDocument = globalThis.document;
  globalThis.window = { localStorage: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => void saved.set(k, v), removeItem: (k) => void saved.delete(k) } };
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  const view = componente("components/voto/useVoto.ts", {
    "@/lib/voto/archivos.ts": { prefetchProofFiles: async () => void calls.push("bajar") },
    "@/lib/voto/correr-prueba.ts": { proveInWorker: () => {} },
    "@/lib/voto/pedidos.ts": {
      ...(await import("../src/lib/voto/pedidos.ts")),
      fetchBallot: async () => ({ id: "b1", question: "¿Cuál?", options: [{ label: "A" }, { label: "B" }, { label: "C" }], enrolled: 5, minEnrolled: 3, voted: 2, status: "open", contractId: CONTRACT, event: { name: "x" }, ...(calls.some((call) => call.startsWith("votar")) && afterVote) }),
      enroll: async () => (calls.push("anotar"), enrollAnswers?.shift() ?? enrollAnswer),
      peopleAfter: async () => ({ after: 0 }),
      castVote: async ({ choice, onStep }) => {
        for (const step of ["downloading", "building", "sending", "confirming"]) onStep(step);
        calls.push(`votar ${choice}`);
        return answers.shift();
      },
      voteOnChain: async () => ({ state: "open" }),
      confirmVote: async () => "open",
    },
  });
  const options = { ballotId: "b1", question: "¿Cuál?", status: "open", passId: "AAAAAAAA", accessKey: "k", checkedIn: true, isSample, onResuelta: () => calls.push("resuelta"), onPaso: focused };
  const now = () => view.render("useVoto", options);
  now(); await settle(); now(); await settle();
  return { calls, now, async vote(choice) { await now().vote(choice); await settle(); return now(); }, close() { view.dispose(); globalThis.window = oldWindow; globalThis.document = oldDocument; } };
}
const without = (calls, ...noise) => calls.filter((call) => !noise.includes(call));

test("en el evento de muestra, tocar un proyecto y Votar alcanza: se anota sola y vota lo elegido", async () => {
  const v = await voter({ isSample: true });
  try {
    assert.equal(v.now().fase, "anotarse");
    const after = await v.vote(1);
    assert.deepEqual(without(v.calls, "bajar"), ["anotar", "votar 1", "resuelta"]);
    assert.deepEqual([after.fase, after.error, after.busy], ["listo", null, null]);
  } finally { v.close(); }
});

test("en el evento de muestra se anota apenas toca una bandera: al tocar Votar ya no espera, y no se anota dos veces", async () => {
  let moved = 0;
  const v = await voter({ isSample: true, focused: () => moved++ });
  try {
    v.now().choose();
    assert.equal(v.now().busy, null, "sigue eligiendo: no hay farol todavía");
    await settle();
    v.now().choose();
    await settle();
    assert.deepEqual([v.now().fase, moved], ["votar", 0], "y el foco no se le va de la bandera");
    assert.deepEqual(without(v.calls, "bajar"), ["anotar"], "ninguna opción salió del celular");
    await v.vote(2);
    assert.deepEqual(without(v.calls, "bajar"), ["anotar", "votar 2", "resuelta"]);
  } finally { v.close(); }
});

test("si toca Votar mientras la están anotando, espera esa misma anotación", async () => {
  const v = await voter({ isSample: true });
  try {
    v.now().choose();
    await v.vote(1);
    assert.deepEqual(without(v.calls, "bajar"), ["anotar", "votar 1", "resuelta"]);
  } finally { v.close(); }
});

test("si anotarla antes no salió, no se dice nada: al tocar Votar se intenta de nuevo, y ahí se dice", async () => {
  const problem = { ok: false, problem: "pending" };
  const again = await voter({ isSample: true, enrollAnswers: [problem] });
  try {
    again.now().choose();
    await settle();
    assert.deepEqual([again.now().fase, again.now().error], ["anotarse", null]);
    await again.vote(0);
    assert.deepEqual(without(again.calls, "bajar"), ["anotar", "anotar", "votar 0", "resuelta"]);
  } finally { again.close(); }
  const never = await voter({ isSample: true, enrollAnswer: problem });
  try {
    never.now().choose();
    await settle();
    assert.equal((await never.vote(0)).error, "pending");
    assert.deepEqual(without(never.calls, "bajar"), ["anotar", "anotar"]);
  } finally { never.close(); }
});

test("en un evento de verdad, votar no anota a nadie: la lista va antes, con su propio botón", async () => {
  const v = await voter({ isSample: false });
  try {
    v.now().choose();
    await settle();
    assert.deepEqual(without(v.calls, "bajar"), [], "tocar una opción tampoco");
    await v.now().enrollMe();
    await settle();
    const enrolled = v.now();
    assert.deepEqual([enrolled.fase, enrolled.isMixed], ["votar", false], "y queda la espera que mezcla su voto");
    assert.ok(enrolled.opensAt > Date.now() + 60_000);
    assert.deepEqual(without(v.calls, "bajar"), ["anotar"], "nada salió todavía");
    await v.vote(2);
    assert.deepEqual(without(v.calls, "bajar"), ["anotar", "votar 2", "resuelta"]);
  } finally { v.close(); }
});

test("si no se pudo anotar, no se vota, y se dice qué pasó", async () => {
  const v = await voter({ isSample: true, enrollAnswer: { ok: false, problem: "not_checked_in" } });
  try {
    const after = await v.vote(0);
    assert.deepEqual(without(v.calls, "bajar"), ["anotar"]);
    assert.deepEqual([after.fase, after.error, after.busy], ["anotarse", "not_checked_in", null]);
  } finally { v.close(); }
});

test("si cierra justo mientras vota, se pasa al resultado y no queda nada por mandar", async () => {
  const v = await voter({ isSample: true, answers: ["closed"], afterVote: { status: "closed" } });
  try {
    const after = await v.vote(1);
    assert.deepEqual([after.fase, after.ballot.status, after.busy, after.isUncertain], ["cerrada", "closed", null, false]);
  } finally { v.close(); }
});

test("sin elegir no se manda nada", async () => {
  const v = await voter({ isSample: true });
  try {
    assert.equal((await v.vote(null)).error, "elegir");
    assert.deepEqual(without(v.calls, "bajar"), []);
    v.now().choose();
    assert.equal(v.now().error, null, "apenas toca una, deja de pedírselo");
  } finally { v.close(); }
});

test("si el voto pudo haber llegado se manda de nuevo el mismo, aunque se toque otro; si seguro que no salió, se elige de nuevo", async () => {
  const doubt = await voter({ isSample: true, answers: ["general", "ok"] });
  try {
    const after = await doubt.vote(1);
    assert.deepEqual([after.isUncertain, after.error], [true, "general"]);
    await doubt.vote(2);
    assert.deepEqual(without(doubt.calls, "bajar"), ["anotar", "votar 1", "votar 1", "resuelta"]);
  } finally { doubt.close(); }
  const failed = await voter({ isSample: true, answers: ["not_sent", "ok"] });
  try {
    assert.equal((await failed.vote(1)).isUncertain, false);
    await failed.vote(2);
    assert.deepEqual(without(failed.calls, "bajar"), ["anotar", "votar 1", "votar 2", "resuelta"]);
  } finally { failed.close(); }
});
