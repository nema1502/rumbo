import assert from "node:assert/strict";
import { test } from "node:test";
import * as person from "../src/components/scene/person/look.ts";

const { lookOf, characterOf, characterCounts, encodeCharacter, decodeCharacter } = person;

test("el código v1 conserva todas las combinaciones, incluidos ambos extras juntos", () => {
  assert.deepEqual(characterCounts, { skin: 7, head: 18, outfit: 13, finish: 3 });
  for (let skin = 0; skin < 7; skin++) {
    for (let head = 0; head < 18; head++) {
      for (let outfit = 0; outfit < 13; outfit++) {
        for (let extra = 0; extra < 4; extra++) {
          for (let finish = 0; finish < 3; finish++) {
            const character = { skin, head, outfit, glasses: !!(extra & 1), wheelchair: !!(extra & 2), finish };
            const code = `1${skin}${head.toString(36)}${outfit.toString(36)}${extra}${finish}`;
            assert.equal(encodeCharacter(character), code);
            assert.deepEqual(decodeCharacter(code), character);
          }
        }
      }
    }
  }
});

test("un código inválido nunca reemplaza al nombre", () => {
  for (const code of [undefined, null, 100000, ["100000"], "", "10000", "1000000", "100000\n", " 100000", "200000", "16HC32", "10!000", "1０0000", "170000", "10i000", "100d00", "100040", "100003"]) {
    assert.equal(decodeCharacter(code), null);
    assert.deepEqual(lookOf("Lía", code), lookOf("Lía"));
  }
});

test("no se codifican índices inválidos ni extras que no sean booleanos", () => {
  const base = { skin: 0, head: 0, outfit: 0, glasses: false, wheelchair: false, finish: 0 };
  assert.equal(encodeCharacter(base), "100000");
  for (const invalid of [{ skin: 7 }, { head: 18 }, { outfit: 13 }, { finish: 3 }, { skin: -1 }, { head: 1.5 }, { outfit: "1" }, { finish: NaN }, { glasses: 1 }, { wheelchair: null }]) {
    assert.throws(() => encodeCharacter({ ...base, ...invalid }));
  }
});

test("la elección manda sobre el nombre y la silla evita que la pollera atraviese el asiento", () => {
  assert.deepEqual(lookOf("Lía", "16h132"), { skin: "#6E4128", hair: "braids", hairColor: "#5A3A22", top: "#F7F2E8", bottom: "#4A5F7D", skirt: false, glasses: true, wheelchair: true, under: null, flower: false, lashes: false, hoops: false, figure: 0, face: 1 });
  assert.equal(lookOf("", "16h110").skirt, true);
  assert.deepEqual(lookOf("", "16h130"), lookOf("Lía", "16h132"));
});

test("la ropa nueva se elige a mano: negra, vibrante o con los colores de Bolivia junto al sombrero amarillo", () => {
  const colors = ["10da00", "10db00", "10dc00"].map((code) => {
    const { top, bottom, hairColor } = lookOf("", code);
    return [top, bottom, hairColor];
  });
  assert.deepEqual(colors, [["#151515", "#080808", "#F5C451"], ["#FF287F", "#4934FF", "#F5C451"], ["#D52B1E", "#007934", "#F5C451"]]);
});

test("sin elegir se conserva el dibujo anterior, incluso si el nombre parece un código", () => {
  assert.deepEqual(lookOf(""), {"skin":"#A86D45","hair":"hat","hairColor":"#35455A","under":{"cut":"ear","color":"#1B1410"},"flower":false,"lashes":false,"hoops":false,"top":"#7750D0","bottom":"#22303F","skirt":false,"glasses":false,"wheelchair":false,"figure":1,"face":1});
  assert.deepEqual(lookOf("Lía Colibrí"), {"skin":"#6E4128","hair":"braids","hairColor":"#241A20","under":null,"flower":true,"lashes":true,"hoops":true,"top":"#22303F","bottom":"#C9543A","skirt":true,"glasses":false,"wheelchair":false,"figure":0,"face":1});
  assert.deepEqual(lookOf("16hc32"), {"skin":"#C58A5E","hair":"curls","hairColor":"#2FB5A8","under":null,"flower":false,"lashes":false,"hoops":false,"top":"#C9543A","bottom":"#5B6B50","skirt":false,"glasses":false,"wheelchair":false,"figure":0,"face":1});
  assert.deepEqual(lookOf("Beto"), {"skin":"#F0CBA8","hair":"short","hairColor":"#2FB5A8","under":null,"flower":false,"lashes":false,"hoops":false,"top":"#7750D0","bottom":"#22303F","skirt":false,"glasses":false,"wheelchair":false,"figure":1,"face":2});
  for (let i = 0; i < 400; i++) {
    const seed = `persona ${i * 7919}`;
    const c = characterOf(seed);
    assert.ok(c.outfit < 10);
    assert.equal(c.finish, 0);
    assert.deepEqual(characterOf(seed, 2), { ...c, finish: 2 });
    const natural = lookOf(seed);
    const chosen = lookOf("", encodeCharacter(c));
    for (const key of ["skin", "hair", "top", "bottom", "glasses", "wheelchair"]) assert.equal(chosen[key], natural[key]);
    assert.deepEqual(lookOf(seed, "invalid"), natural);
    assert.deepEqual(lookOf(seed, encodeCharacter(c)), chosen);
  }
});
