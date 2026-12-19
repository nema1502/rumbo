// Contraste WCAG de los pares sólidos que se publican en docs/marca.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
function colores(selector) {
  assert.ok(css.includes(selector), selector);
  const bloque = css.split(selector)[1]?.split("}")[0] ?? "";
  return Object.fromEntries([...bloque.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(([, nombre, valor]) => [nombre, valor]));
}

function luminancia(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map((par) => {
    const c = parseInt(par, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const dia = colores(":root {");
const noche = colores(':root[data-theme="dark"], .vivo {');
const impresion = colores("@media print");

test("la noche automática coincide con la elegida y la proyección", () => {
  assert.ok(noche.papel);
  assert.deepEqual(colores(':root:not([data-theme="light"]) {'), noche);
});

for (const [nombre, tema] of Object.entries({ dia, noche, impresion })) {
  test(`contraste: ${nombre}`, () => {
    assert.ok(tema.papel && tema.tarjeta && tema.tinta);
    const paleta = { ...dia, ...tema };
    function medir(texto, fondo, minimo = 4.5) {
      assert.ok(paleta[texto] && paleta[fondo], `${texto} / ${fondo}`);
      const [a, b] = [paleta[texto], paleta[fondo]].map(luminancia);
      const razon = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(razon >= minimo, `${texto} / ${fondo}: ${razon} < ${minimo}`);
    }
    for (const fondo of ["papel", "tarjeta"]) {
      for (const texto of ["tinta", "tinta-2", "apagado", "acento-texto", "verde", "alerta"]) medir(texto, fondo);
      for (const borde of ["control", "foco"]) medir(borde, fondo, 3);
    }
    medir("acento-chip", "acento-suave");
    medir("verde-chip", "verde-suave");
    medir("alerta", "alerta-suave");
    medir("tinta", "amarillo-suave");
    medir("tinta-2", "linea");
    medir("sobre-color", "acento");
    medir("sobre-color", "acento-hover");
    medir("sobre-color", "amarillo");
    if (nombre === "noche") {
      medir("amarillo", "amarillo-suave");
      medir("verde", "verde-suave");
      medir("tinta", "proyector-enlace");
    }
    medir("puerta-listo", "puerta-papel", 7);
    medir("puerta-tinta", "puerta-papel", 7);
    medir("puerta-tinta", "puerta-repetido", 7);
    medir("puerta-tinta", "marca-punta");
  });
}

test("las pantallas usan colores de la paleta compartida", () => {
  for (const ruta of ["app/admin/panel", "app/scan/scan", "components/vivo/vivo", "components/evento/evento", "components/stands/stands"]) {
    const pantalla = readFileSync(new URL(`../src/${ruta}.css`, import.meta.url), "utf8");
    assert.doesNotMatch(pantalla, /#[a-f\d]{3,8}\b|(?:rgba?|hsla?)\(/i, ruta);
  }
});
