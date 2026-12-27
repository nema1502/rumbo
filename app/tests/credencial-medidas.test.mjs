// El QR de la credencial se lee en cualquier celular: nada le tapa una esquina. Y él no tapa ninguna luz del aro. Las medidas salen de las
// hojas de estilo de verdad, así que si alguien mueve algo, se nota acá.
import assert from "node:assert/strict";
import { test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";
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

test("por mucha gente que haya, el número de adentro no llega a la brújula de la esquina", () => {
  for (const screen of SCREENS.filter(({ width }) => width < 900)) {
    const vars = { ...styleOf([".pass"], screen), "--gap": "20px" };
    const corner = pixels(styleOf([".pass-flip"], screen).left, vars, screen, screen.width);
    // El último es "1.247": el punto también ocupa su lugar.
    for (const digits of [2, 3, 5]) {
      const count = { ...vars, ...styleOf([".pass-count", ".pass .pass-count"], screen), "--big-digits": String(digits) };
      const right = pixels(count.left, count, screen, screen.width) + pixels("var(--big-size)", count, screen) * digits * 0.56;
      assert.ok(right < corner, `${named(screen)}: con ${digits} cifras termina en ${Math.round(right)}, y la brújula empieza en ${Math.round(corner)}`);
    }
  }
});

test("la tarjeta del QR entra entera en el ancho de la pantalla, y adentro de su aro", () => {
  for (const screen of SCREENS) {
    const { plate, dial } = boxesOn(screen);
    assert.ok(plate.left >= 0 && plate.right <= screen.width, `${named(screen)}: ${JSON.stringify(plate)}`);
    assert.ok(plate.top > dial.top && plate.bottom < dial.bottom, named(screen));
  }
});

test("las luces del aro se ven todas: ni atrás de una esquina del QR, ni pisando la punta, ni afuera de la pantalla", () => {
  const { aroundQr } = componente("components/aura/Dial.tsx").exports;
  /** El aro mide 390 en su papel, y sus luces van en el medio del borde. */
  const [PAPER, RADIUS, BULB] = [390, 186.5, 7.5];
  for (const screen of SCREENS.filter(({ width }) => width >= 360)) {
    const { plate, dial } = boxesOn(screen);
    const scale = (dial.right - dial.left) / PAPER;
    const center = { x: (dial.left + dial.right) / 2, y: (dial.top + dial.bottom) / 2 };
    for (let count = 1; count <= 8; count++) {
      const bearings = aroundQr(count);
      assert.deepEqual(bearings, [...new Set(bearings)].sort((a, b) => a - b), `${count}: en orden y sin repetir`);
      for (const degrees of bearings) {
        const turn = (degrees * Math.PI) / 180;
        const [x, y] = [center.x + Math.sin(turn) * RADIUS * scale, center.y - Math.cos(turn) * RADIUS * scale];
        const isBehindQr = x > plate.left && x < plate.right && y > plate.top && y < plate.bottom;
        assert.ok(!isBehindQr, `${named(screen)}, ${count} luces: la de ${degrees} grados queda atrás del QR`);
        assert.ok(x - BULB * scale >= 0 && x + BULB * scale <= screen.width, `${named(screen)}, ${count} luces: la de ${degrees} grados se sale`);
        assert.ok(Math.min(degrees, 360 - degrees) >= 15, "arriba está la punta");
      }
    }
  }
});

test("sin el QR adentro las luces van parejas y desde arriba: las doce del código de un puesto", () => {
  const dial = componente("components/aura/Dial.tsx").render("Dial", { lights: Array(12).fill("off") });
  const spots = nodes(dial).flatMap(({ type, props }) => (type === "g" && props.transform ? [props.transform.match(/-?[\d.]+/g).map(Number)] : []));
  const bearings = spots.map(([x, y]) => Math.round((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360);
  assert.deepEqual(bearings, Array.from({ length: 12 }, (_, i) => i * 30));
});
