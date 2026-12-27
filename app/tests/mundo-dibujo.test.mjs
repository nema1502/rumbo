// La isla dibujada: la costa sale de los lugares puestos, y los colores de world.css (los que siguen al tema de la
// página) son los mismos que los de la paleta (los que van escritos en la imagen de compartir y en la pared).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const { coastline } = await import("../src/world/flat/coast.ts");
const { ACCENTS, cssName, paintFor, shadesOf } = await import("../src/world/flat/palette.ts");
const { VIEW, placeBox, placeOnPaper } = await import("../src/world/flat/view.ts");
const { ACCENT_IDS, PLACE_IDS, THEME_IDS } = await import("../src/world/types.ts");

// En Windows, git puede dejar el archivo con otro fin de línea.
const css = readFileSync(new URL("../src/world/world.css", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const ALL = PLACE_IDS.filter((id) => id !== "gate");

/** Los colores de un bloque de world.css: { "--w-ink": ["#1c3252", "#0d1b30"] }. */
function shadesInCss(selector) {
  const start = css.indexOf(`\n${selector} {\n  --w-`);
  assert.ok(start >= 0, `falta ${selector}`);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...block.matchAll(/(--w-[\w-]+): (.+);/g)].map(([, name, value]) => {
      const sides = /^var\(--w-day, (\S+)\) var\(--w-night, (\S+)\)$/.exec(value);
      return [name, sides ? [sides[1], sides[2]] : [value, value]];
    }),
  );
}

test("world.css y la paleta dicen los mismos colores, de día y de noche", () => {
  for (const theme of THEME_IDS) {
    for (const accent of ACCENT_IDS) {
      const written = { ...shadesInCss(".flat"), ...shadesInCss(`.flat[data-world="${theme}"]`), ...shadesInCss(`.flat[data-accent="${accent}"]`) };
      const wanted = Object.fromEntries(Object.entries(shadesOf({ theme, accent })).map(([name, shade]) => [cssName(name), [...shade]]));
      assert.deepEqual(written, wanted, `${theme} ${accent}`);
    }
  }
});

test("docs/marca.md publica los colores que se pueden elegir", () => {
  const brand = readFileSync(new URL("../../docs/marca.md", import.meta.url), "utf8");
  for (const id of ACCENT_IDS) assert.ok(brand.includes(ACCENTS[id].accent.map((color) => color.toUpperCase()).join(" | ")), id);
});

test("con la luz de la página los colores son variables; con la luz fija van escritos", () => {
  const look = { theme: "island", accent: "green" };
  assert.equal(paintFor(look, "auto")("creamShade"), "var(--w-cream-shade)");
  assert.equal(paintFor(look, "day")("accent"), ACCENTS.green.accent[0]);
  assert.equal(paintFor(look, "night")("accent"), ACCENTS.green.accent[1]);
});

test("el papel mide lo mismo en la hoja de estilos y en el dibujo", () => {
  const sizes = [...css.matchAll(/(\d+) \/ (\d+)/g)].map(([, width, height]) => [Number(width), Number(height)]);
  assert.ok(sizes.length >= 2);
  for (const size of sizes) assert.deepEqual(size, [VIEW.width, VIEW.height]);
});

/** Si un punto del papel cae adentro de un contorno. */
function isInside({ x, y }, outline) {
  let inside = false;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  });
  return inside;
}

test("cada lugar puesto está en tierra firme, y el que falta queda en el agua", () => {
  for (const id of ALL.filter((place) => place !== "fountain")) {
    assert.equal(isInside(placeOnPaper(id), coastline([id], 0.75, 84)), true, `${id} puesto`);
    assert.equal(isInside(placeOnPaper(id), coastline([], 0, 84)), false, `${id} sin poner`);
  }
});

test("la isla es la misma sin importar en qué orden se pusieron los lugares", () => {
  const near = (a, b) => a.every((point, i) => Math.hypot(point.x - b[i].x, point.y - b[i].y) < 3);
  assert.ok(near(coastline(ALL, 0, 60), coastline([...ALL].reverse(), 0, 60)));
});

test("la isla entera y cada cartel entran en el papel", () => {
  const right = VIEW.x + VIEW.width;
  const bottom = VIEW.y + VIEW.height;
  for (const { x, y } of coastline(ALL, -1.9, 84)) assert.ok(x > VIEW.x && x < right && y > VIEW.y && y < bottom, `${x} ${y}`);
  for (const id of PLACE_IDS) {
    const { left, top, width, height } = placeBox(id);
    assert.ok(left >= 0 && top >= 0 && left + width <= 100 && top + height <= 100, id);
  }
});
