// Contraste WCAG de los pares sólidos que se publican en docs/marca.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CREAM, INK, TIP_COLOR } from "../src/components/marca/aro.ts";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
function colores(selector, fuente = css) {
  assert.ok(fuente.includes(selector), selector);
  const bloque = fuente.split(selector)[1]?.split("}")[0] ?? "";
  return Object.fromEntries([...bloque.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(([, nombre, valor]) => [nombre, valor]));
}

function luminancia(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map((par) => {
    const c = parseInt(par, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** El contraste entre dos colores, de 1 a 21. */
function contraste(uno, otro) {
  const [a, b] = [uno, otro].map(luminancia);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const dia = colores(":root {");
const noche = colores(':root[data-theme="dark"], .vivo {');
const impresion = colores("@media print");

test("la noche automática coincide con la elegida y la proyección", () => {
  assert.ok(noche.papel);
  assert.deepEqual(colores(':root:not([data-theme="light"]) {'), noche);
});

test("la portada usa los mismos pares de contraste que la app", () => {
  const sitio = archivo("../../site/styles.css");
  const claro = colores(":root, .pb-pantalla {", sitio);
  const oscuro = colores(':root[data-theme="dark"], .seccion-demo {', sitio);
  for (const [app, portada] of [[dia, claro], [{ ...dia, ...noche }, { ...claro, ...oscuro }]]) {
    for (const nombre of ["papel", "tarjeta", "tinta", "tinta-2", "apagado", "linea", "control", "foco", "sobre-color", "acento", "acento-hover", "acento-texto", "acento-chip", "acento-suave", "verde", "verde-chip", "verde-suave", "amarillo", "amarillo-suave"]) {
      assert.equal(portada[nombre], app[nombre], nombre);
    }
  }
});

for (const [nombre, tema] of Object.entries({ dia, noche, impresion })) {
  test(`contraste: ${nombre}`, () => {
    assert.ok(tema.papel && tema.tarjeta && tema.tinta);
    const paleta = { ...dia, ...tema };
    function medir(texto, fondo, minimo = 4.5) {
      assert.ok(paleta[texto] && paleta[fondo], `${texto} / ${fondo}`);
      const razon = contraste(paleta[texto], paleta[fondo]);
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
    if (nombre !== "impresion") {
      const panel = readFileSync(new URL("../src/app/admin/panel.css", import.meta.url), "utf8").split("@media print")[0];
      function fondoBarra(selector) {
        const bloque = panel.split(`${selector} {`)[1]?.split("}")[0];
        return bloque?.match(/background: var\(--([\w-]+)\)/)?.[1];
      }
      for (const barra of [".barra", ".barra-verde", ".barra-amarillo"]) {
        medir(fondoBarra(`${barra} > span`), fondoBarra(".barra"), 3);
      }
    }
    medir("sobre-color", "acento");
    medir("sobre-color", "acento-hover");
    medir("sobre-color", "amarillo");
    if (nombre === "noche") {
      medir("amarillo", "amarillo-suave");
      medir("verde", "verde-suave");
      medir("tinta", "proyector-enlace");
    }
    medir("puerta-tinta", "puerta-listo", 7);
    medir("puerta-tinta", "puerta-papel", 7);
    medir("puerta-tinta", "puerta-repetido", 7);
    medir("puerta-no", "puerta-papel", 7);
    medir("puerta-noche", "puerta-papel", 7);
    medir("puerta-tinta", "marca-punta");
  });
}

test("desde el fondo de la fila, el verde es el veredicto que más se ve: el que más contrasta con la noche del escáner", () => {
  const [entro, yaEntro, no] = ["listo", "repetido", "no"].map((nombre) => contraste(dia[`puerta-${nombre}`], dia["puerta-noche"]));
  assert.ok(entro > yaEntro && yaEntro > no, `${entro}, ${yaEntro}, ${no}`);
});

function archivo(ruta) {
  return readFileSync(new URL(ruta, import.meta.url), "utf8");
}

test("las pantallas usan colores de la paleta compartida", () => {
  for (const ruta of ["app/admin/panel", "app/scan/scan", "components/kit/kit", "components/vivo/vivo", "components/evento/ingreso-pollar", "components/stands/stands"]) {
    const pantalla = readFileSync(new URL(`../src/${ruta}.css`, import.meta.url), "utf8");
    assert.doesNotMatch(pantalla, /#[a-f\d]{3,8}\b|(?:rgba?|hsla?)\(/i, ruta);
  }
});

test("la noche del escáner llega hasta la barra del navegador y a la pantalla con la que abre si está instalado", () => {
  const { background_color, theme_color } = JSON.parse(archivo("../public/scan/manifest.webmanifest"));
  const barra = archivo("../src/app/scan/page.tsx").match(/themeColor: "(#\w+)"/)?.[1];
  assert.deepEqual([barra, background_color, theme_color], Array(3).fill(dia["puerta-noche"]));
});

test("la tinta y la punta que van sueltas son las del tema, y la insignia para LinkedIn lleva los colores de la noche", () => {
  assert.deepEqual([INK, CREAM, TIP_COLOR].map((color) => color.toLowerCase()), [dia.tinta, noche.tinta, dia["marca-punta"]]);
  const paleta = archivo("../src/components/evento/InsigniaLinkedIn.tsx").match(/const COLORS = \{(.*)\};/)[1];
  const colores = [...paleta.matchAll(/(\w+): "(#\w+)"/g)];
  assert.equal(colores.length, 6);
  const enCss = (nombre) => nombre.replace(/[A-Z\d]/g, (letra) => `-${letra.toLowerCase()}`);
  for (const [, nombre, valor] of colores) assert.equal(valor.toLowerCase(), noche[enCss(nombre)], nombre);
});
