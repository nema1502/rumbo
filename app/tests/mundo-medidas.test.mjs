// En la bandeja de armar hay diez lugares, cada uno con su nombre abajo: ninguno puede tocar al de al lado, o se leen como una sola
// palabra. Las medidas salen de la hoja de estilos de verdad, así que si alguien mueve algo, se nota acá.
import assert from "node:assert/strict";
import { test } from "node:test";
import { styleSheet } from "./lib/hoja-de-estilos.mjs";

const { dictionaries, makeT } = await import("../src/i18n/index.ts");
const { emWidth } = await import("../src/lib/em-width.ts");
const { TEMPLATE_IDS } = await import("../src/lib/plantillas.ts");
const { placeText } = await import("../src/world/place-text.ts");
const { PLACE_IDS } = await import("../src/world/types.ts");
const { styleOf, pixels } = styleSheet("components/world/build/build.css");

/** Celulares parados, una tableta y las computadoras, de la más angosta a una pantalla grande. */
const SCREENS = [
  [320, 568], [360, 740], [390, 844], [430, 932], [768, 1024], [900, 640], [1000, 640], [1024, 768], [1100, 700], [1180, 820], [1280, 600],
  [1366, 650], [1440, 900], [1920, 1080],
].map(([width, height]) => ({ width, height }));

/** Estos nombres van con la letra de los textos, que es un quinto más ancha que la de los títulos, la que mide emWidth. */
const WIDER = 1.2;
const IN_A_ROW = 5;

function trayOn(screen) {
  const px = (value) => pixels(value, {}, screen, screen.width);
  const tray = styleOf([".build-tray"], screen);
  const letter = px(styleOf([".build-piece"], screen)["font-size"]);
  // En una computadora van todos en una fila. En un celular, cinco y cinco, y se reparten el ancho.
  if (tray["grid-auto-flow"] === "column") return { letter, cell: px(tray["grid-auto-columns"]), row: PLACE_IDS.length };
  const width = px(styleOf([".build-bottom"], screen).width ?? "100vw");
  const [, side] = tray.padding.split(" ");
  return { letter, cell: (width - 2 * px(side)) / IN_A_ROW, row: IN_A_ROW };
}

test("en la bandeja ningún nombre toca al de al lado, en ninguna pantalla y en los dos idiomas", () => {
  for (const screen of SCREENS) {
    const { letter, cell, row } = trayOn(screen);
    for (const lang of Object.keys(dictionaries)) {
      for (const template of TEMPLATE_IDS) {
        const names = PLACE_IDS.map((id) => placeText(makeT(lang), template, id, "corto"));
        const widths = names.map((name) => emWidth(name) * WIDER * letter);
        for (let i = 1; i < names.length; i++) {
          if (i % row === 0) continue;
          const air = cell - (widths[i - 1] + widths[i]) / 2;
          assert.ok(air >= 2, `${screen.width}x${screen.height}, ${lang}: entre "${names[i - 1]}" y "${names[i]}" quedan ${air.toFixed(1)} píxeles`);
        }
      }
    }
  }
});
