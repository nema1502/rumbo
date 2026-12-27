// Cuando el nodo de Stellar está lleno contesta "retry later": no es un error de lo que se pidió, y se le vuelve a preguntar.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { BUSY_DELAYS_MS, askWhileBusy, isBusyAnswer, isBusyStatus } = await import("../src/lib/nodo-ocupado.ts");
const { getRpc } = await import("../src/server/stellar.ts");
const { NodeError, chainHasVote } = await import("../src/lib/voto/nodo.ts");

// Lo que contestó el nodo de la red de prueba el 27 de diciembre de 2026.
const LLENO = { jsonrpc: "2.0", id: 1, error: { code: -32004, message: "preflight queue full; retry later" } };
const con = (respuestas) => {
  const visto = { pedidos: 0, esperas: [] };
  return { visto, sleep: async (ms) => void visto.esperas.push(ms), ask: async () => {
    const r = respuestas[Math.min(visto.pedidos++, respuestas.length - 1)];
    if (r instanceof Error) throw r;
    return { data: r };
  } };
};
const conEstado = (status) => Object.assign(new Error(`status ${status}`), { response: { status } });

test("reconoce a un nodo lleno, y no confunde otros errores con eso", () => {
  assert.equal(isBusyAnswer(LLENO), true);
  for (const otro of [null, undefined, "", {}, { result: {} }, { error: { code: -32602, message: "invalid params" } }, { error: null }]) assert.equal(isBusyAnswer(otro), false);
  assert.deepEqual([200, 400, 404, 429, 500, 502, 503, 504, undefined].filter(isBusyStatus), [429, 502, 503, 504]);
});

test("vuelve a preguntar con esperas que crecen, y devuelve la respuesta buena", async () => {
  const r = con([LLENO, conEstado(429), { result: { ok: 1 } }]);
  assert.deepEqual(await askWhileBusy(r.ask, undefined, r.sleep), { data: { result: { ok: 1 } } });
  assert.deepEqual([r.visto.pedidos, r.visto.esperas], [3, BUSY_DELAYS_MS.slice(0, 2)]);
});

test("si no se desocupa, se rinde con lo que contestó; un error de verdad no se reintenta", async () => {
  const lleno = con([LLENO]);
  assert.deepEqual(await askWhileBusy(lleno.ask, undefined, lleno.sleep), { data: LLENO });
  assert.equal(lleno.visto.pedidos, BUSY_DELAYS_MS.length + 1);
  for (const error of [conEstado(400), new TypeError("fetch failed")]) {
    const r = con([error]);
    await assert.rejects(askWhileBusy(r.ask, undefined, r.sleep), error);
    assert.equal(r.visto.pedidos, 1);
  }
});

test("todo lo que el servidor le pregunta al nodo pasa por ahí, y el celular de quien vota también insiste", async (t) => {
  const pedidos = [];
  const original = globalThis.fetch;
  globalThis.__rumboRpc = undefined;
  globalThis.fetch = async (url, init) => {
    const { method } = JSON.parse(init.body);
    pedidos.push(method);
    return new Response(JSON.stringify(pedidos.length < 2 ? LLENO : { jsonrpc: "2.0", id: 1, result: { status: "healthy", latestLedger: 77, entries: [] } }), { headers: { "content-type": "application/json" } });
  };
  t.after(() => {
    globalThis.fetch = original;
    globalThis.__rumboRpc = undefined;
  });
  assert.equal((await getRpc().getHealth()).status, "healthy");
  assert.deepEqual(pedidos, ["getHealth", "getHealth"]);

  pedidos.length = 0;
  const CONTRATO = "CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB";
  assert.deepEqual(await chainHasVote(CONTRATO, "1"), { counted: false, ledger: 77 });
  assert.equal(pedidos.length, 2);
  let veces = 0;
  await assert.rejects(chainHasVote(CONTRATO, "1", async () => (veces++, new Response("", { status: 503 }))), NodeError);
  assert.equal(veces, 3, "dos insistencias y se rinde");
});
