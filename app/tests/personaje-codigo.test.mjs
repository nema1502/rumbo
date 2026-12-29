// El personaje que cada quien arma (components/scene/person/character.ts): el código dice a la persona entera, tocar una pieza no mueve las
// demás, y quien no eligió nada se ve como siempre.
import assert from "node:assert/strict";
import { test } from "node:test";

const { characterOf, lookOf, rollCharacter } = await import("../src/components/scene/person/look.ts");
const { CLOTH_COLORS, HAIR_COLORS, HEADS, OUTFITS, SKINS, colorOn, decodeCharacter, encodeCharacter, isOwnChoice, paintOf, recolored, wear, withHead, withoutFinish } = await import("../src/components/scene/person/character.ts");
const { readName } = await import("../src/components/scene/person/reading.ts");

const FIRST = "Ana,Rosa,Lucía,Camila,Valentina,María,Beto,Hugo,Mateo,Omar,Guido,Alex,Noa,Inti,Sami,Wei".split(",");
const LAST = "Rojas,Paz,Reyes,Flores,Vaca,Cruz,Mejía,Quispe,Suárez,Salazar,Tucán,Salar".split(",");
const NAMES = ["", ...FIRST.flatMap((first) => LAST.flatMap((last) => [`${first} ${last}`, `${first} ${last} López`]))];

test("con su código, y sin su nombre, cada quien se ve igual que por su nombre", () => {
  for (const name of NAMES) assert.deepEqual(lookOf("", encodeCharacter(characterOf(name))), lookOf(name), name);
});

/** Lo que se ve de cada pieza. Con la silla se va la pollera, que atraviesa el asiento. */
const TOUCHES = {
  skin: [(c) => ({ ...c, skin: (c.skin + 3) % SKINS.length }), ["skin"]],
  head: [(c) => withHead(c, (c.head + 1) % HEADS.length), ["hair", "hairColor", "under", "brim"]],
  color: [recolored, ["hairColor", "under", "brim"]],
  outfit: [(c) => ({ ...c, outfit: (c.outfit + 1) % OUTFITS.length, vivid: true }), ["top", "bottom", "vivid"]],
  figure: [(c) => ({ ...c, figure: (c.figure + 1) % 3 }), ["figure"]],
  wheelchair: [(c) => ({ ...c, wheelchair: !c.wheelchair }), ["wheelchair", "skirt"]],
  finish: [(c) => ({ ...c, finish: 2 }), []],
  ...Object.fromEntries(["glasses", "flower", "lashes", "hoops", "skirt"].map((piece) => [piece, [(c) => ({ ...c, [piece]: !c[piece] }), [piece]]])),
};

test("tocar una pieza no mueve las demás: quien va de pantalón y toca los anteojos sigue de pantalón", () => {
  for (const name of NAMES) for (const [touch, [change, itsOwn]] of Object.entries(TOUCHES)) {
    const [before, after] = [lookOf(name), lookOf(name, encodeCharacter(change(characterOf(name))))];
    const moved = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
    assert.deepEqual(moved.filter((key) => !itsOwn.includes(key)), [], `${name}, ${touch}`);
    // En la silla, pedir la pollera no se ve: se guarda para cuando se pare
    if (itsOwn.length > 0 && !(touch === "skirt" && before.wheelchair)) assert.ok(moved.length > 0, `${name}, ${touch}: se tiene que notar`);
  }
});

const BASE = { skin: 0, head: 0, hair: 0, cloth: 0, outfit: 0, figure: 0, face: 0, glasses: false, wheelchair: false, flower: false, lashes: false, hoops: false, skirt: false, vivid: false, finish: 0 };

test("cada pieza va y vuelve en diez letras, sola y con todas las demás al tope", () => {
  assert.equal(encodeCharacter(BASE), "2000000000");
  const most = { skin: SKINS.length, head: HEADS.length, hair: HAIR_COLORS.length, cloth: CLOTH_COLORS.length, outfit: OUTFITS.length, figure: 3, face: 3, finish: 3 };
  const full = { ...Object.fromEntries(Object.entries(most).map(([piece, count]) => [piece, count - 1])), glasses: true, wheelchair: true, flower: true, lashes: true, hoops: true, skirt: true, vivid: true };
  const seen = new Set();
  for (const from of [BASE, full]) for (const [piece, value] of Object.entries(from)) {
    for (const next of typeof value === "boolean" ? [false, true] : Array.from({ length: most[piece] }, (_, i) => i)) {
      const character = { ...from, [piece]: next };
      const code = encodeCharacter(character);
      assert.match(code, /^2[0-9a-z]{9}$/);
      assert.deepEqual(decodeCharacter(code), character);
      seen.add(code);
    }
  }
  assert.ok(seen.size > 100);
  assert.throws(() => encodeCharacter({ ...BASE, skin: SKINS.length }));
  for (const invalid of [{ head: HEADS.length }, { hair: 12 }, { cloth: 7 }, { outfit: 13 }, { finish: 3 }, { figure: 3 }, { face: -1 }, { skin: -1 }, { head: 1.5 }, { outfit: "1" }, { finish: NaN }, { glasses: 1 }, { wheelchair: null }, { vivid: undefined }]) {
    assert.throws(() => encodeCharacter({ ...BASE, ...invalid }), JSON.stringify(invalid));
  }
});

test("un código roto, de otra versión o con una pieza que no existe nunca reemplaza al nombre", () => {
  for (const code of [undefined, null, 2000000000, ["2000000000"], "", "200000000", "20000000000", "2000000000\n", " 2000000000", "1000000000", "3000000000", "2A00000000", "2!00000000", "2700000000", "20a0000000", "200c000000", "2000700000", "20000d0000", "2000009000", "2000000w00", "2000000040", "2000000003", "100000", "16h132"]) {
    assert.equal(decodeCharacter(code), null, String(code));
    assert.deepEqual(lookOf("Lía", code), lookOf("Lía"));
  }
});

test("a la pared el código le llega sin el acabado, y dibuja a la misma persona", () => {
  const code = encodeCharacter({ ...characterOf("Lía Colibrí"), finish: 2 });
  assert.deepEqual(decodeCharacter(withoutFinish(code)), characterOf("Lía Colibrí"));
  assert.deepEqual(lookOf("", withoutFinish(code)), lookOf("Lía Colibrí"));
});

test("sentada no lleva pollera, y al pararse vuelve", () => {
  const standing = { ...BASE, skirt: true };
  assert.deepEqual([standing, { ...standing, wheelchair: true }].map((c) => wear(c).skirt), [true, false]);
});

test("el sombrero de cada quien lleva abajo su pelo, y al sacárselo vuelve con el color que tenía", () => {
  const pink = { ...BASE, head: HEADS.findIndex(([hair]) => hair === "long"), hair: HAIR_COLORS.indexOf("#E77FA8") };
  const covered = HEADS.flatMap(([hair], head) => (hair === "hat" ? [wear({ ...pink, head })] : []));
  assert.equal(covered.length, 4);
  for (const { under, brim, hairColor } of covered) assert.deepEqual([under?.color ?? brim, hairColor], ["#E77FA8", CLOTH_COLORS[0]]);
  const scarf = withHead(pink, HEADS.findIndex(([hair]) => hair === "headscarf"));
  assert.equal(wear(scarf).hairColor, "#086958", "la tela llega de su color, y no del que tenía el sombrero");
  assert.equal(wear(withHead(scarf, 0)).hairColor, "#E77FA8");
});

test("el botón del color cambia siempre lo que se ve, y da la vuelta entera sin repetir", () => {
  for (const [head] of HEADS.entries()) {
    const shown = [];
    for (let c = recolored({ ...BASE, head }); shown.length < 20 && !shown.includes(colorOn(c)); c = recolored(c)) shown.push(colorOn(c));
    assert.ok(shown.length >= 5, `${HEADS[head]}: ${shown.length} colores`);
    assert.equal(new Set(shown).size, shown.length);
    const [now, next] = [{ ...BASE, head }, recolored({ ...BASE, head })];
    assert.notDeepEqual(wear(now), wear(next), String(HEADS[head]));
    assert.equal(paintOf(now) === "cloth", HEADS[head].length === 1 && ["hat", "headscarf"].includes(HEADS[head][0]));
  }
});

/** Un dado que sale siempre distinto y siempre igual en cada corrida. */
const dice = () => { let seed = 7; return (count) => ((seed = (seed * 48271) % 2147483647) % count); };

test("ninguna cabeza de las que se ofrecen es el sello de un lugar: el gorro de lana queda para las fotos de grupo", () => {
  assert.equal(HEADS.length, 10);
  assert.ok(!HEADS.some(([hair]) => hair === "chullo"));
});

test("el dado da otra persona cada vez, de las que le tocan a su nombre, y no reparte la silla de ruedas ni el pañuelo", () => {
  for (const [name, wheelchair] of [["Ana Rojas", false], ["Beto Mejía", false], ["Alex Cruz", true]]) {
    const roll = dice();
    let now = { ...characterOf(name), wheelchair, finish: 1 };
    const shown = { hair: new Set(), top: new Set(), figure: new Set(), skirt: new Set(), lashes: new Set() };
    let glasses = 0;
    for (let i = 0; i < 400; i++) {
      const next = rollCharacter(name, now, roll);
      assert.equal(decodeCharacter(encodeCharacter(next)) !== null, true);
      assert.ok(!isOwnChoice(next.head));
      assert.deepEqual([next.wheelchair, next.finish], [wheelchair, 1]);
      assert.ok(next.figure !== now.figure && next.outfit !== now.outfit && (next.head !== now.head || next.hair !== now.hair || next.cloth !== now.cloth), "se nota que se tiró");
      glasses += next.glasses;
      for (const key of Object.keys(shown)) shown[key].add(wear(next)[key]);
      now = next;
    }
    assert.ok(glasses > 60 && glasses < 140, `${name}: ${glasses} de 400 con anteojos`);
    assert.ok(shown.hair.size >= 3 && shown.top.size === OUTFITS.length && shown.figure.size === 3, name);
    const reads = readName(name);
    assert.deepEqual([...shown.lashes], [reads === "f"], name);
    assert.deepEqual([...shown.skirt].sort(), reads === "f" ? [false, true] : [false], name);
  }
});

test("a quien se sacó las pestañas el dado no se las vuelve a poner, y a quien se las puso no se las saca", () => {
  const roll = dice();
  let [without, withThem] = [{ ...characterOf("Ana Rojas"), lashes: false }, { ...characterOf("Beto Mejía"), lashes: true }];
  for (let i = 0; i < 60; i++) {
    [without, withThem] = [rollCharacter("Ana Rojas", without, roll), rollCharacter("Beto Mejía", withThem, roll)];
    assert.deepEqual([without.lashes, without.flower, without.skirt, withThem.lashes], [false, false, false, true]);
  }
});

test("la ropa nueva se elige a mano: negra, vibrante o con los colores de Bolivia junto al sombrero amarillo", () => {
  const colors = [10, 11, 12].map((outfit) => {
    const { top, bottom, hairColor } = wear({ ...BASE, outfit, head: 5 });
    return [top, bottom, hairColor];
  });
  assert.deepEqual(colors, [["#151515", "#080808", "#F5C451"], ["#FF287F", "#4934FF", "#F5C451"], ["#D52B1E", "#007934", "#F5C451"]]);
  for (const name of NAMES) assert.ok(characterOf(name).outfit < 10, name);
});

test("sin elegir se conserva el dibujo anterior, incluso si el nombre parece un código", () => {
  assert.deepEqual(lookOf(""), {"skin":"#A86D45","hair":"hat","hairColor":"#35455A","under":{"cut":"ear","color":"#1B1410"},"flower":false,"lashes":false,"hoops":false,"top":"#7750D0","bottom":"#22303F","skirt":false,"glasses":false,"wheelchair":false,"figure":1,"face":1});
  assert.deepEqual(lookOf("Lía Colibrí"), {"skin":"#6E4128","hair":"braids","hairColor":"#241A20","under":null,"flower":true,"lashes":true,"hoops":true,"top":"#22303F","bottom":"#C9543A","skirt":true,"glasses":false,"wheelchair":false,"figure":0,"face":1});
  assert.deepEqual(lookOf("16hc32"), {"skin":"#C58A5E","hair":"curls","hairColor":"#2FB5A8","under":null,"flower":false,"lashes":false,"hoops":false,"top":"#C9543A","bottom":"#5B6B50","skirt":false,"glasses":false,"wheelchair":false,"figure":0,"face":1});
  assert.deepEqual(lookOf("Beto"), {"skin":"#F0CBA8","hair":"short","hairColor":"#2FB5A8","under":null,"flower":false,"lashes":false,"hoops":false,"top":"#7750D0","bottom":"#22303F","skirt":false,"glasses":false,"wheelchair":false,"figure":1,"face":2});
  assert.notDeepEqual(lookOf("2000000000"), lookOf("", "2000000000"));
});
