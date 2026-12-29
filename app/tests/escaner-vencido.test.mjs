import test from "node:test";
import assert from "node:assert/strict";
import { estadoDeSincronizacion, avisoDeSincronizacion, dejaDeLeer } from "../src/lib/escaner-sync-estado.ts";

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

test("un puesto lo cierra Rumbo y no el portal de un wifi, que contesta 401 o 404 sin motivo", () => {
  for (const status of [401, 403, 404, 502]) assert.equal(estadoDeSincronizacion(status), null);
});

test("con la ficha vencida deja de leer una mesa, pero no la puerta; con el código cambiado o el evento terminado, todas", () => {
  assert.deepEqual(["gate", "benefit", "mesa", "stand"].map((puesto) => dejaDeLeer("vencida", puesto)), [false, true, true, true]);
  for (const estado of ["cerrado", "sacado", "eventoVencido"]) assert.equal(dejaDeLeer(estado, "gate"), true);
});
