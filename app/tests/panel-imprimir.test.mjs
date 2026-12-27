import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib/entorno.mjs";
import { dibujar } from "./lib/dibujar.mjs";

const { CasillaImpresion, ImprimirPases } = await import("../src/components/panel/ImprimirPases.tsx");
const pase = (id, status = "active", revokedAt = null) => ({ id, name: `Persona ${id}`, status, revokedAt });
const pases = [pase("A"), pase("B", "pending"), pase("C", "checked_in"), pase("D", "active", "2026-01-01"), pase("E"), pase("F")];
const hoja = "/api/admin/muestra/credenciales";

function botones(ids, lang = "es", passes = pases) {
  return dibujar(ImprimirPases, { slug: "muestra", passes, elegidas: new Set(ids) }, lang);
}

test("la casilla identifica a la persona y solo permite elegir credenciales vigentes", () => {
  const casilla = (pass, lang) => dibujar(CasillaImpresion, { pass, elegida: true, onElegir() {} }, lang);
  assert.match(casilla(pases[0]), /type="checkbox"/);
  assert.match(casilla(pases[0]), /aria-label="Imprimir la credencial de Persona A/);
  assert.match(casilla(pases[2], "en"), /aria-label="Print pass for Persona C/);
  assert.match(casilla(pases[2]), /checked=""/);
  for (const pass of [pases[1], pases[3]]) {
    assert.match(casilla(pass), /disabled=""/);
    assert.doesNotMatch(casilla(pass), /checked=""/);
  }
});

test("cuenta y enlaza solo las tres elegidas que siguen vigentes tras actualizar la lista", () => {
  const ids = ["A", "B", "C", "D", "F", "ausente"];
  for (const [lang, texto] of [["es", "Imprimir 3 credenciales"], ["en", "Print 3 passes"]]) {
    assert.ok(botones(ids, lang).includes(`href="${hoja}?ids=A,C,F" target="_blank" rel="noopener">${texto}</a>`));
  }
  assert.match(botones(["C"]), /Imprimir 1 credencial</);
  assert.match(botones(["C"], "en"), /Print 1 pass</);
});

test("si el enlace sería demasiado largo, avisa y ofrece la hoja entera sin truncar la selección", () => {
  const muchas = Array.from({ length: 200 }, (_, i) => pase(`CREDENCIAL${i}`));
  const ids = muchas.map((p) => p.id);
  for (const [lang, texto] of [["es", "Elegiste 200"], ["en", "You selected 200"]]) {
    const html = botones(ids, lang, muchas);
    assert.ok(html.includes(texto));
    assert.ok(html.includes(`href="${hoja}"`));
    assert.doesNotMatch(html, /\?ids=/);
  }
});

test("sin selección se sigue abriendo la hoja completa", () => {
  assert.ok(botones([]).includes(`href="${hoja}" target="_blank" rel="noopener"`));
  assert.doesNotMatch(botones([]), /\?ids=/);
});
