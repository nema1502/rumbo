// En /scan no queda nada que saque al voluntario del escáner (issue #35): la marca va sin enlace, sin pie y
// sin los botones de idioma y tema en la cabecera. El idioma y el tema quedan en la pantalla de abrir el puesto.
// Las demás páginas siguen con su cabecera y su pie.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { esEscaner } from "../src/components/escaner/ruta.ts";

const fuente = (ruta) => readFile(new URL(`../src/${ruta}`, import.meta.url), "utf8");

test("esEscaner reconoce /scan y lo que cuelga de él, y nada más", () => {
  for (const ruta of ["/scan", "/scan/", "/scan/algo"]) assert.equal(esEscaner(ruta), true, ruta);
  for (const ruta of ["/", "/scanner", "/e/scan", "/admin", "", null, undefined]) assert.equal(esEscaner(ruta), false, String(ruta));
});

test("la cabecera de la app esconde el idioma, el tema y el pie en el escáner", async () => {
  const layout = await fuente("app/layout.tsx");
  const bloques = [...layout.matchAll(/<FueraDelEscaner>([\s\S]*?)<\/FueraDelEscaner>/g)].map((m) => m[1]);
  assert.ok(bloques.length > 0, "el layout usa FueraDelEscaner");
  const fuera = bloques.join("\n");
  for (const pieza of ["<SelectorIdioma", "<BotonTema", "<footer"]) {
    assert.ok(fuera.includes(pieza), `${pieza} va dentro de FueraDelEscaner`);
    assert.equal(layout.split(pieza).length - 1, fuera.split(pieza).length - 1, `${pieza} no aparece fuera de FueraDelEscaner`);
  }
  // la marca sigue en todas las páginas
  assert.match(layout, /<Marca /);

  const envoltorio = await fuente("components/escaner/FueraDelEscaner.tsx");
  assert.match(envoltorio, /^"use client";/);
  assert.match(envoltorio, /usePathname\(\)/);
  assert.match(envoltorio, /esEscaner\(/);
});

test("en el escáner la marca va sola, sin enlace a la portada", async () => {
  const marca = await fuente("components/Marca.tsx");
  assert.match(marca, /^"use client";/);
  assert.match(marca, /esEscaner\(usePathname\(\)\)/);
  // fuera del escáner sigue siendo el enlace al inicio; en el escáner, un elemento sin href
  assert.match(marca, /<Link className="marca" href="\/"/);
  assert.match(marca, /<span className="marca">/);
});

test("el idioma y el tema están en la pantalla de abrir el puesto, y no con el puesto abierto", async () => {
  const escaner = await fuente("components/escaner/Escaner.tsx");
  const inicio = escaner.indexOf('if (fase === "elegir" || !sesion)');
  const fin = escaner.indexOf("const { snapshot } = sesion;");
  assert.ok(inicio > 0 && fin > inicio);
  const abrir = escaner.slice(inicio, fin);
  assert.match(abrir, /\{ajustes && <div className="fila esc-ajustes">\{ajustes\}<\/div>\}/);
  const abierto = escaner.slice(fin);
  assert.doesNotMatch(abierto, /ajustes|<SelectorIdioma|<BotonTema|href=/);
  // la página arma los ajustes y se los pasa al escáner; Escaner.tsx no los importa
  const pagina = await fuente("app/scan/page.tsx");
  assert.match(pagina, /<SelectorIdioma \/>/);
  assert.match(pagina, /<BotonTema \/>/);
  assert.match(pagina, /<Escaner demo=\{demo === "1"\} ajustes=\{ajustes\} \/>/);
  assert.doesNotMatch(escaner, /SelectorIdioma|BotonTema/);
});
