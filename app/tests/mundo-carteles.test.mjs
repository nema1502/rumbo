// El nombre del evento en el cartel de la puerta y en el telón: con la letra más grande que entre, en dos renglones como mucho
// y sin partir una palabra. Un nombre larguísimo se corta donde se entiende, y nunca queda en una letra que no se lee. Y los
// carteles con el número de cada lugar, que se leen enteros en cualquier pantalla.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib/azar.mjs";

const { signLines } = await import("../src/world/engine/kit/board.ts");
const { Labels } = await import("../src/world/engine/view/labels.ts");

/** Una letra mide un poco más de la mitad de su alto. */
const medir = (texto, letra) => texto.length * letra * 0.55;
const CARTEL = { maxWidth: 440, maxLetter: 84, minLetter: 40 };
const escribir = (nombre) => signLines(nombre, medir, CARTEL);

test("un nombre corto va en un renglón, con la letra grande", () => {
  assert.deepEqual(escribir("DevFest"), { lines: ["DevFest"], letter: 84 });
});

test("uno mediano pasa a dos renglones antes que achicarse", () => {
  const { lines, letter } = escribir("Hackatón Santa Cruz");
  assert.deepEqual(lines, ["Hackatón", "Santa Cruz"]);
  assert.ok(letter > 70, `${letter}`);
  // Los dos renglones, lo más parejos que se pueda: así la letra es más grande, y "La Paz" no queda partida.
  assert.deepEqual(signLines("Meetup La Paz", medir, { ...CARTEL, maxWidth: 400 }).lines, ["Meetup", "La Paz"]);
});

test("uno larguísimo se corta por palabras, no termina en un «de» y se sigue leyendo", () => {
  for (const nombre of ["Hackatón Nacional de Startups de Stellar Santa Cruz de la Sierra 2027", "Encuentro de Comunidades de Tecnología y Arte del Oriente Boliviano"]) {
    const { lines, letter } = escribir(nombre);
    assert.equal(lines.length, 2);
    assert.ok(letter >= CARTEL.minLetter);
    for (const line of lines) assert.ok(medir(line, letter) <= CARTEL.maxWidth, line);
    assert.ok(nombre.startsWith(lines.join(" ")), lines.join(" "));
    assert.doesNotMatch(lines[1], /\s(?:de|la|y|del)$/);
  }
});

test("una sola palabra que no entra se escribe igual: en blanco parecería que falta el nombre", () => {
  assert.deepEqual(escribir("Electroencefalografistas"), { lines: ["Electroencefalografistas"], letter: 40 });
  assert.deepEqual(escribir("  "), { lines: [], letter: 84 });
});

// ---------- Los carteles de los lugares ----------

/** Dónde queda cada cartel en una portátil de 1366 por 650, y si se lo ve. Miden 100 por 24. */
function carteles(lugares) {
  const labels = new Labels();
  labels.resize(1366, 650);
  const elementos = lugares.map(({ x, y }, i) => {
    const style = { removeProperty() {} };
    labels.pin(`lugar-${i}`, { offsetWidth: 100, offsetHeight: 24, style }, () => ({ x, y, visible: true }));
    return style;
  });
  labels.step(true);
  return elementos.map(({ transform, opacity }) => {
    const [x, y] = [...transform.matchAll(/(-?[\d.]+)px/g)].map(([, n]) => Number(n));
    return { izquierda: x - 50, derecha: x + 50, arriba: y - 24, abajo: y, seVe: opacity === "1" };
  });
}

test("un cartel que se cortaba contra el borde de la pantalla entra entero", () => {
  const [arriba, alCostado, enElMedio] = carteles([{ x: 700, y: 10 }, { x: 1360, y: 300 }, { x: 400, y: 400 }]);
  assert.deepEqual([arriba.arriba, arriba.seVe], [8, true], "el del faro, que en una portátil queda contra el techo");
  assert.deepEqual([alCostado.derecha, alCostado.seVe], [1358, true]);
  assert.deepEqual([enElMedio.izquierda, enElMedio.abajo, enElMedio.seVe], [350, 400, true], "los demás no se mueven");
});

test("el saludo de fin de año puede verse a medias, y atrás de un panel no se ve", () => {
  const labels = new Labels();
  labels.resize(1366, 650);
  const style = { removeProperty() {} };
  const anchor = { x: 600, y: 200, visible: true, shine: 0.42 };
  labels.pin("year", { offsetWidth: 100, offsetHeight: 24, style }, () => anchor, "alone");
  const seen = () => {
    labels.step(false);
    return Number(style.opacity);
  };
  assert.equal(seen(), 0.42);
  delete anchor.shine;
  assert.equal(seen(), 1);
  labels.setPanels([{ x: 500, y: 100, width: 300, height: 300 }]);
  assert.equal(seen(), 0);
});

test("el de un lugar que quedó afuera de la pantalla no se amontona en el borde, y uno que taparía a otro se apaga", () => {
  const [lejos, bajo] = carteles([{ x: 700, y: -200 }, { x: -80, y: 300 }]);
  assert.deepEqual([lejos.seVe, bajo.seVe], [false, false]);
  const [atras, adelante] = carteles([{ x: 700, y: 12 }, { x: 720, y: 34 }]);
  assert.deepEqual([atras.seVe, adelante.seVe], [false, true]);
});
