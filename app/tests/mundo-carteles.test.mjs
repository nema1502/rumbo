// El nombre del evento en el cartel de la puerta y en el telón: con la letra más grande que entre, en dos renglones como mucho
// y sin partir una palabra. Un nombre larguísimo se corta donde se entiende, y nunca queda en una letra que no se lee.
import assert from "node:assert/strict";
import { test } from "node:test";

const { signLines } = await import("../src/world/engine/kit/board.ts");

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
