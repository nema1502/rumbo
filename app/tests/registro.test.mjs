// Lo que el servidor escribe en su registro: sin correos, y sin que un texto largo lo haga esperar.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { describeForLog, withoutEmails } from "../src/server/log.ts";

test("el registro no lleva correos, y lo demás queda como estaba", () => {
  assert.equal(withoutEmails("falló ana.perez+x@example.com, y <beto@example.org>: 550"), "falló [correo], y <[correo]>: 550");
  assert.equal(describeForLog(new Error("sin correos")), "sin correos");
  assert.equal(describeForLog("de texto@example.com"), "de [correo]");
});

test("el registro de inscripción, equipos y borradores no recibe el error crudo de la base", () => {
  const error = new Error("correo duplicado: prueba@example.org");
  assert.equal(describeForLog(error), "correo duplicado: [correo]");

  const sinFiltrar = [];
  for (const archivo of [
    "src/app/api/evento/[slug]/inscripcion/firma/route.ts",
    "src/app/api/evento/[slug]/inscripcion/pollar/route.ts",
    "src/app/api/evento/[slug]/inscripcion/route.ts",
    "src/app/e/[slug]/equipo/actions.ts",
    "src/app/e/[slug]/inscripcion/actions.ts",
    "src/server/kit/guardar-borrador.ts",
    "src/server/world/drafts.ts",
  ]) {
    const fuente = readFileSync(new URL("../" + archivo, import.meta.url), "utf8");
    for (const linea of fuente.split("\n")) {
      if (/console\.error\(.*,\s*error\s*\)/.test(linea)) sinFiltrar.push(archivo);
    }
  }
  assert.deepEqual(sinFiltrar, []);
});

test("un texto muy largo no hace esperar al servidor", () => {
  const empezo = performance.now();
  withoutEmails("!".repeat(200_000));
  assert.ok(performance.now() - empezo < 1_000, "antes tardaba más de diez segundos");
});
