// Lo que el servidor escribe en su registro: sin correos, y sin que un texto largo lo haga esperar.
import assert from "node:assert/strict";
import { test } from "node:test";
import { describeForLog, withoutEmails } from "../src/server/log.ts";

test("el registro no lleva correos, y lo demás queda como estaba", () => {
  assert.equal(withoutEmails("falló ana.perez+x@example.com, y <beto@sub.example.org>: 550"), "falló [correo], y <[correo]>: 550");
  assert.equal(describeForLog(new Error("sin correos")), "sin correos");
  assert.equal(describeForLog("de texto@example.com"), "de [correo]");
});

test("un texto muy largo no hace esperar al servidor", () => {
  const empezo = performance.now();
  withoutEmails("!".repeat(200_000));
  assert.ok(performance.now() - empezo < 1_000, "antes tardaba más de diez segundos");
});
