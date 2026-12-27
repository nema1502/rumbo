import "./lib/alias.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const { SYNC_BATCH_SIZE } = await import("../src/lib/escaner-api.ts");
const { RequestTimeout } = await import("../src/lib/http.ts");
const { errorAlAgregarEnPuerta, falloDeRedAlSincronizar } = await import("../src/lib/escaner-timeout.ts");
const { escaner } = await import("../src/i18n/escaner.ts");

const timeout = new RequestTimeout("/api/scan/sync", 120_000);

test("la sincronización manda lotes de dos", () => assert.equal(SYNC_BATCH_SIZE, 2));

test("un timeout solo deja al escáner sin conexión si falla la consulta de hora", async () => {
  assert.equal(await falloDeRedAlSincronizar(timeout, async (url, opts) => {
    assert.equal(url, "/api/hora");
    assert.equal(opts.cache, "no-store");
    return Response.json({ now: Date.now() });
  }), false);
  assert.equal(await falloDeRedAlSincronizar(timeout, async () => Response.json(null, { status: 503 })), true);
  assert.equal(await falloDeRedAlSincronizar(timeout, async () => { throw new TypeError("sin red"); }), true);
  let sondeos = 0;
  assert.equal(await falloDeRedAlSincronizar(new Error("HTTP 503"), async () => {
    sondeos++;
    return Response.json({ now: Date.now() });
  }), true);
  assert.equal(sondeos, 0);
});

test("el alta demorada pide buscar a la persona, no reenviar la inscripción", () => {
  const aviso = errorAlAgregarEnPuerta(timeout);
  assert.equal(escaner.es[aviso], "La inscripción se está preparando. Buscá a la persona por nombre en un minuto.");
  assert.equal(escaner.en[aviso], "The registration is being processed. Search for the person by name in a minute.");
  assert.equal(errorAlAgregarEnPuerta(new Error("sin red")), "escaner.agregar.error.failed");
});
