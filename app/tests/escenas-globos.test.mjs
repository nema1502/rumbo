// El "?" y el menú se cierran tocando afuera: mientras están abiertos, su botón mide la pantalla entera. Con un transform en el botón,
// o en algo que lo contenga, pasa a medir lo que mide el dibujo, y tocar afuera no hace nada. No se ve en una foto, así que se cuida acá.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = (path) => readFileSync(new URL(`../src/components/${path}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** Cada regla, con su selector y lo que declara. Las de adentro de un @media también. */
const rules = (text) => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));
/** Lo que hace que un position: fixed de adentro ya no mida la pantalla. */
const CATCHES_FIXED = /(?:^|[;\s])(?:transform|scale|rotate|translate|filter|backdrop-filter|perspective|will-change|contain)\s*:(?!\s*none)/;

test("abierto, el botón del «?» y el del menú no se hunden al apretar", () => {
  const sinking = rules(css("scene/scene.css")).filter(({ selector, body }) => /\.pop[^\s>]* > summary:active/.test(selector) && CATCHES_FIXED.test(body));
  assert.ok(sinking.length > 0, "cerrado sí se hunde");
  for (const { selector } of sinking) assert.match(selector, /\.pop:not\(\[open\]\) > summary:active/);
});

test("lo que lleva un «?» adentro no se corre ni se achica con transform", () => {
  const holders = { "lost/lost.css": [".offline-mark"], "login/login.css": [".login-head", ".login-step"], "album/album.css": [".album-account"] };
  for (const [path, selectors] of Object.entries(holders)) {
    const own = rules(css(path)).filter(({ selector }) => selectors.some((holder) => selector.split(",").some((part) => part.trim().endsWith(holder))));
    assert.ok(own.length > 0, path);
    for (const { selector, body } of own) assert.doesNotMatch(body, CATCHES_FIXED, `${path} ${selector}`);
  }
});
