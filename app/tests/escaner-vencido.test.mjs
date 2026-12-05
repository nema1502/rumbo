import test from "node:test";
import assert from "node:assert/strict";
import { estadoDeSincronizacion, avisoDeSincronizacion } from "../src/lib/escaner-sync-estado.ts";

test("el evento vencido no se puede reabrir y queda marcado para revisar", () => {
  const estado = estadoDeSincronizacion(401, "expired");
  assert.equal(estado, "eventoVencido");
  assert.deepEqual(avisoDeSincronizacion[estado], {
    texto: "escaner.codigoVencido", reabrir: false, motivoRechazo: "evento vencido",
  });
});

test("la ficha vencida y el código cambiado siguen ofreciendo reabrir", () => {
  assert.deepEqual(avisoDeSincronizacion[estadoDeSincronizacion(401, "session_expired")], {
    texto: "escaner.sesionVencida", reabrir: true, motivoRechazo: null,
  });
  for (const status of [401, 404]) {
    assert.deepEqual(avisoDeSincronizacion[estadoDeSincronizacion(status, "wrong_code")], {
      texto: "escaner.puestoCerrado", reabrir: true, motivoRechazo: "puesto cerrado",
    });
  }
  assert.equal(estadoDeSincronizacion(500, "expired"), null);
});
