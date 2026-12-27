// El QR de la credencial se lee en cualquier celular: nada le tapa una esquina. Las medidas salen de las hojas de estilo de verdad, así
// que si alguien mueve algo, se nota acá.
import assert from "node:assert/strict";
import { test } from "node:test";
import { styleSheet } from "./lib/hoja-de-estilos.mjs";

const { styleOf, pixels } = styleSheet("components/aura/scene.css", "components/pass/pass.css", "components/pass/pass-wide.css");

/** Celulares con y sin las barras del navegador, parados y acostados, una tableta y dos computadoras. */
const SCREENS = [
  [320, 454], [320, 568], [320, 640], [360, 560], [360, 592], [360, 740], [375, 553], [375, 667], [390, 560], [390, 664], [390, 844], [412, 915], [430, 932],
  [568, 320], [844, 390], [768, 1024], [900, 640], [1280, 720], [1440, 900],
].map(([width, height]) => ({ width, height }));

const boxesOn = (screen) => {
  const vars = styleOf([".pass"], screen);
  const px = (value, whole) => pixels(value, { ...vars, "--gap": "20px" }, screen, whole);
  /** Desde la izquierda o desde la derecha, según cuál esté puesta. */
  const boxOf = ({ left, right, top, width, height = width, "margin-left": shift = "0px" }) => {
    const wide = px(width, screen.width);
    const x = left && left !== "auto" ? px(left, screen.width) + px(shift, screen.width) : screen.width - px(right, screen.width) - wide;
    return { left: x, right: x + wide, top: px(top, screen.height), bottom: px(top, screen.height) + px(height, screen.height) };
  };
  const bar = styleOf([".scene-bar"], screen);
  const menu = styleOf([".pop > summary"], screen);
  const [, sidePadding] = bar.padding.split(" ");
  return {
    plate: boxOf({ ...styleOf([".pass-rail"], screen), height: "var(--plate)" }),
    dial: boxOf(styleOf([".pass-dial"], screen)),
    menu: boxOf({ right: sidePadding, top: `calc((${bar.height} - ${menu.height}) / 2)`, width: menu.width }),
    flip: boxOf(styleOf([".pass-flip", '[data-qr="up"] .pass-flip'], screen)),
  };
};

const touch = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const named = ({ width, height }) => `${width}x${height}`;

test("con el QR levantado, el botón que vuelve a la isla no lo toca, ni toca el menú, en ninguna pantalla", () => {
  for (const screen of SCREENS) {
    const { plate, menu, flip } = boxesOn(screen);
    assert.ok(!touch(flip, plate), `${named(screen)}: el botón ${JSON.stringify(flip)} tapa el QR ${JSON.stringify(plate)}`);
    assert.ok(!touch(flip, menu), `${named(screen)}: el botón tapa el menú`);
    assert.ok(flip.right - flip.left >= 44 && flip.left >= 0 && flip.top >= 0, `${named(screen)}: el dedo lo alcanza`);
  }
});

test("la tarjeta del QR entra entera en el ancho de la pantalla, y adentro de su aro", () => {
  for (const screen of SCREENS) {
    const { plate, dial } = boxesOn(screen);
    assert.ok(plate.left >= 0 && plate.right <= screen.width, `${named(screen)}: ${JSON.stringify(plate)}`);
    assert.ok(plate.top > dial.top && plate.bottom < dial.bottom, named(screen));
  }
});
