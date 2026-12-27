// Contraste WCAG de los pares sólidos que se publican en docs/marca.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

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

test("las letras de la portada se leen sobre el cielo de cada isla, de día y de noche", () => {
  const [isla, sitio] = [archivo("../../site/isla.css"), archivo("../../site/styles.css")];
  const claro = colores(":root, .pb-pantalla {", sitio);
  const oscuro = { ...claro, ...colores(':root[data-theme="dark"], .seccion-demo {', sitio) };
  // En órbita las letras son siempre las de la noche: ver "Portada", en styles.css
  const cielos = [
    ['[data-world="orbit"]{', "w-deep", oscuro, oscuro],
    ...[...new Set([...archivo("../../site/islas.js").matchAll(/data-accent=\\"(\w+)\\"/g)].map((m) => m[1]))].map((color) => [`[data-accent="${color}"]{`, "w-tint", claro, oscuro]),
  ];
  assert.equal(cielos.length, 3);
  for (const [selector, fondo, deDia, deNoche] of cielos) {
    for (const [bloque, letras] of [[selector, deDia], [`:root[data-theme="dark"] ${selector}`, deNoche]]) {
      const cielo = colores(bloque, isla)[fondo];
      for (const [nombre, minimo] of [["tinta", 4.5], ["tinta-2", 4.5], ["apagado", 4.5], ["acento-texto", 4.5], ["control", 3], ["foco", 3]]) {
        const [a, b] = [letras[nombre], cielo].map(luminancia);
        const razon = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        assert.ok(razon >= minimo, `${nombre} sobre ${bloque} ${cielo}: ${razon}`);
      }
    }
  }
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
    medir("puerta-listo", "puerta-papel", 7);
    medir("puerta-tinta", "puerta-papel", 7);
    medir("puerta-tinta", "puerta-repetido", 7);
    medir("puerta-tinta", "marca-punta");
  });
}

function archivo(ruta) {
  return readFileSync(new URL(ruta, import.meta.url), "utf8");
}

test("los íconos de la app y el escáner coinciden con la marca reducida", () => {
  const marca = archivo("../../site/assets/mark.svg").trim();
  for (const ruta of ["../src/app/icon.svg", "../public/scan/icono.svg"]) assert.equal(archivo(ruta).trim(), marca, ruta);
});

// Comparar el dibujo sin el contenedor, normalizando los atributos JSX y la tinta de cada soporte.
function brujulas(ruta) {
  const dibujos = archivo(ruta).match(/<circle cx="32" cy="32" r="29"[^>]*>[\s\S]*?<circle cx="32" cy="32" r="4"[^>]*>/g) ?? [];
  return dibujos.map((svg) => svg.replaceAll("strokeWidth", "stroke-width")
    .replaceAll("{OG_COLORS.texto}", '"currentColor"').replaceAll("${color}", "currentColor")
    .replaceAll("${COLOR.acento}", "#E8541E").replaceAll("var(--marca-punta)", "#E8541E")
    .replace(/>\s+</g, "><").replaceAll(" />", "/>").replaceAll('opacity="0.', 'opacity=".'));
}

for (const [ruta, cantidad] of [
  ["../../site/index.html", 2], ["../../site/numeros.html", 1], ["../../site/og.html", 1],
  ["../src/components/Marca.tsx", 1], ["../src/app/e/[slug]/opengraph-image.tsx", 1],
  ["../src/server/evento/credencial-svg.ts", 1], ["../scripts/grabar-recorrido.mjs", 1],
]) {
  test(`brújula con eje hueco y punta fija: ${ruta}`, () => {
    const [logo] = brujulas("../../site/assets/logo.svg");
    assert.deepEqual(brujulas(ruta), Array(cantidad).fill(logo));
  });
}

test("las pantallas usan colores de la paleta compartida", () => {
  for (const ruta of ["app/admin/panel", "app/scan/scan", "components/kit/kit", "components/vivo/vivo", "components/evento/evento", "components/stands/stands"]) {
    const pantalla = readFileSync(new URL(`../src/${ruta}.css`, import.meta.url), "utf8");
    assert.doesNotMatch(pantalla, /#[a-f\d]{3,8}\b|(?:rgba?|hsla?)\(/i, ruta);
  }
});
