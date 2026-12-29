// Una medida de alto que el navegador no conoce (svh y dvh, de 2022), guardada en una variable, no se saltea: deja en nada todo lo que la
// usa, y la pantalla de elegir qué armar quedaba amontonada en un punto. Acá se cuida lo que ya tiene su respaldo.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n").replace(/\/\*[\s\S]*?\*\//g, "");

test("el alto de la pantalla tiene un respaldo que conoce cualquiera, y el nuevo solo donde se entiende", () => {
  const css = read("app/globals.css");
  assert.match(css, /:root \{ --dvh: 1vh; --svh: 1vh; \}\n@supports \(height: 1dvh\) \{ :root \{ --dvh: 1dvh; --svh: 1svh; \} \}/);
});

test("al elegir, al armar y en la credencial, ninguna variable guarda una medida que un navegador viejo no conozca", () => {
  for (const path of ["components/world/build/choose.css", "components/world/build/build.css", "components/world/build/cards/cards.css", "components/pass/pass.css", "world/world.css"]) {
    for (const [declaration] of read(path).matchAll(/--[\w-]+:[^;{}]*/g)) assert.doesNotMatch(declaration, /\d(?:[sdl]vh|cq[wh])\b/, `${path}: ${declaration}`);
  }
});

test("la hoja de compartir entra entera: donde el alto no se entendía, la imagen se cortaba y el aro del video tapaba la cruz", () => {
  assert.doesNotMatch(read("components/pass/glow/glow.css"), /\d[sdl]vh\b/);
});

test("donde la cabecera no se puede esconder, la pantalla de armar va adelante: el nombre del evento no se tapa", () => {
  for (const [path, name] of [["components/world/build/build.css", "build"], ["components/world/build/choose.css", "choose"]]) {
    const [, layer] = new RegExp(`@supports not selector\\(:has\\(a\\)\\) \\{ \\.${name} \\{ z-index: (\\d+); \\} \\}`).exec(read(path));
    const [, header] = /\.cabecera \{[^}]*z-index: (\d+);/.exec(read("app/globals.css"));
    assert.ok(Number(layer) > Number(header), path);
  }
});
