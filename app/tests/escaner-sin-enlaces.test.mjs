// En /scan no queda nada que saque al voluntario del escáner (issue #35): la marca va sin enlace, sin pie y
// sin los botones de idioma y tema en la cabecera. El idioma queda en el menú de la pantalla de abrir el puesto.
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
  // El idioma, el tema y el ingreso se escriben una vez, en `acciones`, y van en la cabecera y en el menú de las escenas.
  const acciones = layout.match(/const acciones = \(([\s\S]*?)\n  \);/)?.[1] ?? "";
  for (const pieza of ["<SelectorIdioma", "<BotonTema"]) {
    assert.ok(acciones.includes(pieza), `${pieza} va en acciones`);
    assert.equal(layout.split(pieza).length, 2, `${pieza} no aparece en otro lado`);
  }
  const usos = layout.split("{acciones}").length - 1;
  assert.deepEqual([usos, fuera.includes("{acciones}"), layout.includes("<SceneMenuItems items={acciones}>")], [2, true, true]);
  assert.equal(layout.split("<footer").length, fuera.split("<footer").length, "el pie tampoco sale en el escáner");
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
  assert.match(marca, /<a className="marca" href="\/"/);
  assert.match(marca, /<span className="marca">/);
});

test("el idioma está en el menú de la pantalla de abrir el puesto, y no con el puesto abierto", async () => {
  const escaner = await fuente("components/escaner/Escaner.tsx");
  const inicio = escaner.indexOf('if (fase === "elegir" || !sesion)');
  const fin = escaner.indexOf("const { snapshot } = sesion;");
  assert.ok(inicio > 0 && fin > inicio);
  const abrir = escaner.slice(inicio, fin);
  assert.match(abrir, /<OpenStation[^>]*settings=\{ajustes\}/);
  assert.match(await fuente("components/escaner/OpenStation.tsx"), /<Pop className="scene-menu"[^\n]*>\s*\{settings\}\s*<\/Pop>/);
  const abierto = escaner.slice(fin);
  assert.doesNotMatch(abierto, /ajustes|<SelectorIdioma|<BotonTema|href=/);
  // la página arma los ajustes y se los pasa al escáner; Escaner.tsx no los importa
  const pagina = await fuente("app/scan/page.tsx");
  assert.match(pagina, /<SelectorIdioma \/>/);
  // El escáner es siempre de noche: el botón del tema no cambiaría nada.
  assert.doesNotMatch(pagina, /BotonTema/);
  assert.match(pagina, /<Escaner demo=\{demo === "1"\} ajustes=\{ajustes\} \/>/);
  assert.doesNotMatch(escaner, /SelectorIdioma|BotonTema/);
});

test("arriba, en el escáner, no va el menú de las escenas: saca de la página", async () => {
  assert.match(await fuente("components/scene/SceneMenu.tsx"), /if \(esEscaner\(usePathname\(\)\)\) return null;/);
});

test("lo que falta mandar va al lado de las rayas del menú, y no apilado encima", async () => {
  // Al compilar, scene.css queda después de scan.css: con el mismo peso, el botón redondo de las escenas pisaba al del escáner.
  assert.match(await fuente("components/scene/scene.css"), /\n\.pop > summary \{[^}]*display: grid/);
  assert.match(await fuente("app/scan/scan.css"), /\n\.esc-menu\.pop > summary \{ display: flex/);
});

test("el veredicto está entero en el primer cuadro: en la puerta no se anima nada", async () => {
  const estilos = await fuente("app/scan/scan.css");
  const animado = [...estilos.matchAll(/([^{}]+)\{[^{}]*(?:animation|transition)[^{}]*\}/g)].map(([, selector]) => selector.trim().split("\n").at(-1).trim());
  // Lo único que se mueve es la aguja que frena y la persona que llega a la mira, y eso es solo del evento de muestra.
  assert.deepEqual(animado, [".esc-lente .esc-mira-punta", ".esc-lente-vista > *", ".esc-en-mano"]);
});
