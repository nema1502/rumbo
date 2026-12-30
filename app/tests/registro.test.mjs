// Lo que el servidor escribe en su registro: sin correos, y sin que un texto largo lo haga esperar.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { describeForLog, withoutEmails } from "../src/server/log.ts";

test("el registro no lleva correos, y lo demás queda como estaba", () => {
  assert.equal(withoutEmails("falló ana.perez+x@example.com, y <beto@example.org>: 550"), "falló [correo], y <[correo]>: 550");
  assert.equal(describeForLog(new Error("sin correos")), "sin correos");
  assert.equal(describeForLog("de texto@example.com"), "de [correo]");
});

test("un texto muy largo no hace esperar al servidor", () => {
  const empezo = performance.now();
  withoutEmails("!".repeat(200_000));
  assert.ok(performance.now() - empezo < 1_000, "antes tardaba más de diez segundos");
});

test("ninguna página ni pieza del servidor escribe un error entero: el de la base puede traer los datos de una persona", () => {
  const src = new URL("../src/", import.meta.url);
  const files = ["app/", "server/"].flatMap((dir) => readdirSync(new URL(dir, src), { recursive: true }).map((name) => dir + name.replaceAll("\\", "/")).filter((name) => /\.tsx?$/.test(name)));
  assert.ok(files.length > 200, "encontró los archivos");
  const loose = files.filter((name) => {
    const code = readFileSync(new URL(name.split("/").map(encodeURIComponent).join("/"), src), "utf8");
    // Lo que corre en el navegador escribe en la consola de quien lo usa, y no en el registro.
    return !/^(\/\/[^\n]*\n|\s)*"use client"/.test(code) && /console\.\w+\([^;\n]*,\s*(error|err|e|cause)\)/.test(code);
  });
  assert.deepEqual(loose, [], "van con describeForLog(error)");
});
