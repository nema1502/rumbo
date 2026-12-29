// El QR de la credencial se lee en cualquier celular: nada le tapa una esquina. Y él no tapa ninguna luz del aro. El nombre también se lee
// entero: la persona no lo pisa. Las medidas salen de las hojas de estilo de verdad, así que si alguien mueve algo, se nota acá.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fluid, LINE, NAME_ROOM, nameLines, nameSize } from "../src/components/scene/big-name.ts";
import { besideName, LOW_REACH, linesPast, REACH } from "../src/components/pass/beside.ts";
import { componente, nodes } from "./lib/componente.mjs";
import { styleSheet } from "./lib/hoja-de-estilos.mjs";

const { styleOf, pixels } = styleSheet("components/scene/scene.css", "components/scene/big.css", "components/pass/pass.css", "components/pass/pass-wide.css");

/** Celulares con y sin las barras del navegador, parados y acostados, una tableta y cuatro computadoras. */
const SCREENS = [
  [320, 454], [320, 568], [320, 640], [360, 560], [360, 592], [360, 640], [360, 740], [360, 800], [375, 553], [375, 667], [390, 560], [390, 664], [390, 750], [390, 844], [393, 695], [402, 714], [414, 750], [440, 796],
  [412, 785], [412, 915], [430, 932], [568, 320], [844, 390], [768, 1024], [900, 640], [1024, 768], [1280, 720], [1366, 650], [1440, 900],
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
  const { aroundQr } = componente("components/scene/Dial.tsx").exports;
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
  const dial = componente("components/scene/Dial.tsx").render("Dial", { lights: Array(12).fill("off") });
  const spots = nodes(dial).flatMap(({ type, props }) => (type === "g" && props.transform ? [props.transform.match(/-?[\d.]+/g).map(Number)] : []));
  const bearings = spots.map(([x, y]) => Math.round((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360);
  assert.deepEqual(bearings, Array.from({ length: 12 }, (_, i) => i * 30));
});

// ---------- La persona y su nombre ----------

/** De una a cinco palabras, y una sola de 22 letras. */
const NAMES = [
  "Lía", "Maximiliano", "Ana Paz", "Valentina Rojas", "Zoe Toborochi", "Juan Carlos Mamani", "Valentina Ejemplo Rojas", "María Fernanda Quispe Mamani",
  "Juan Carlos Gutiérrez Villarroel", "María de los Ángeles Choque", "José Luis Fernando Condori Huanca", "Maximilianoalexandrino",
];

/** Cuánto más ancha sale la letra que en la tabla (lib/em-width.ts), según su tamaño: la fuente la ensancha cuando es chica. Medido en Chrome. */
const wider = (letter) => (letter < 30 ? 1.07 : letter < 40 ? 1.05 : letter < 60 ? 1.03 : 1);

/** Con el QR arriba: cada renglón del nombre, la línea que le sigue, y la persona en lo más que puede ocupar, con su silla y el resplandor entero. */
function besideOn(name, screen, hasButton) {
  const { "data-long": long, style } = besideName(name);
  const when = (selector) => (long ? [`[data-long="${long}"] ${selector}`] : []);
  const vars = {
    ...styleOf([".pass", ...(long ? [`.pass[data-long="${long}"]`] : []), ...(long && hasButton ? [`.pass[data-long="${long}"]:has(.scene-action)`, ".pass[data-long]:has(.scene-action)"] : [])], screen),
    ...style, "--gap": "20px", "--name-size": fluid(nameSize(name, NAME_ROOM)),
  };
  const px = (value) => pixels(value, vars, screen, screen.width);
  // La persona se dibuja en un papel de 240 por 352 que se achica desde los pies. Con su resplandor entero mide 369 de alto. Para los costados es
  // la silla la que más ocupa: 172 para el lado de su nombre y 188 para el otro.
  const me = styleOf([".pass-me"], screen);
  const [scale, middle] = [(px(me.width) / 240) * px("var(--shore-size)"), screen.width / 2 + px("var(--shore-x)")];
  const feet = px("var(--h)") + px("var(--foot)") - px(me.bottom) - 0.03 * 352 * (px(me.width) / 240) + px("var(--shore-y)");
  const person = { left: middle - 172 * scale, middle, right: middle + 188 * scale, top: feet - 369 * scale, bottom: feet };

  const who = styleOf([".pass-who", ...when(".pass-who")], screen);
  const letter = px(styleOf([".big-name", ".pass-who .big-name", ...when(".pass-who .big-name")], screen)["font-size"]);
  const [left, top] = [px(who.left), px(who.top)];
  const room = screen.width - left - px(who.right);
  const boxOf = (width, from, tall) => {
    const start = who["justify-items"] === "center" ? left + (room - width) / 2 : left;
    return { left: start, right: start + width, top: from, bottom: from + tall };
  };
  const lines = nameLines(name, letter * wider(letter), room).map((width, i) => boxOf(width, top + i * LINE * letter, LINE * letter));
  // "Con vos somos 17"
  const line = boxOf(screen.width < 900 ? 180 : 290, lines.at(-1).bottom + px(who.gap), 1.1 * px(styleOf([".pass-line"], screen)["font-size"] ?? "2.2rem"));
  return { person, lines, line, letter, room };
}

test("la persona nunca pisa su nombre ni la línea de abajo, con botón y sin botón, en ninguna pantalla", () => {
  for (const screen of SCREENS) {
    for (const name of NAMES) {
      for (const hasButton of [false, true]) {
        const { person, lines, line } = besideOn(name, screen, hasButton);
        for (const box of [...lines, line]) assert.ok(!touch(person, box), `${named(screen)}, ${name}${hasButton ? ", con botón" : ""}: ${JSON.stringify(person)} pisa ${JSON.stringify(box)}`);
        // Baja lo justo: con el botón puede quedar parada atrás, y sin él siempre pisa adentro de la escena.
        if (!hasButton) assert.ok(person.bottom < Math.max(screen.height - 26, 600), `${named(screen)}, ${name}: los pies se ven`);
      }
    }
  }
});

test("ninguna palabra del nombre se parte, tampoco una de 22 letras en un celular de 360", () => {
  for (const screen of SCREENS.filter(({ width }) => width >= 360)) {
    for (const name of NAMES) {
      const { letter, room } = besideOn(name, screen, false);
      const widest = Math.max(...name.split(" ").map((word) => nameLines(word, letter * wider(letter), room)[0]));
      assert.ok(widest <= room, `${named(screen)}, ${name}: una palabra mide ${Math.round(widest)} y tiene ${Math.round(room)}`);
    }
  }
});

test("un nombre corto va con la letra más grande que hay, y en una pantalla alta la persona no se mueve de la orilla", () => {
  const [tall, low, bars] = [[390, 844], [390, 750], [390, 664]].map(([width, height]) => ({ width, height }));
  const letters = (name) => [tall, low, bars].map((screen) => Math.round(besideOn(name, screen, false).letter));
  assert.deepEqual(["Lía", "Ana Paz", "Valentina Rojas"].map(letters), [[66, 66, 53], [66, 66, 53], [56, 56, 45]]);
  assert.deepEqual(["Lía", "Ana"].map((name) => linesPast(name, REACH)), [0, 0]);
  const { person } = besideOn("Lía", tall, false);
  assert.deepEqual([Math.round(person.middle), Math.round(person.bottom)], [316, 710], "en la orilla, donde siempre");
});

test("lo que baja sale de dónde termina cada renglón, y no de cuántas letras tiene el nombre", () => {
  const [short, long] = ["Maximiliano Paz", "Luis Mamani Paz"];
  assert.equal(short.length, long.length);
  assert.deepEqual([short, long].map((name) => linesPast(name, REACH)), [1, 2], "al lado de Paz hay lugar, y al lado de Mamani Paz no");
  assert.deepEqual(["Ana Paz", "Maximiliano Paz", "María Fernanda Quispe Mamani"].map((name) => linesPast(name, LOW_REACH)), [0, 1, 2]);
});
