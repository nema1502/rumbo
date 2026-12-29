// La figura de la credencial encendida (components/scene/person/Hero.tsx): son tres, a cada persona le toca una según su nombre, y en
// cualquiera sigue siendo ella, con lo que lleva en la cabeza, su piel, su falda, sus lentes y su silla de ruedas.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "../scripts/lib/componentes.mjs";

const { Hero, heroShape } = await import("../src/components/scene/person/Hero.tsx");
const { faceShape } = await import("../src/components/scene/person/hero/kit.tsx");
const { lookOf } = await import("../src/components/scene/person/look.ts");
const { DIAL, ECLIPSE, LOW_ECLIPSE, CARD, nameOnPlate, numberSize, standing } = await import("../src/components/pass/glow/layout.ts");

const HEADS = ["short", "bun", "long", "braids", "hat", "curls", "headscarf", "chullo"];
const FINISHES = ["black", "color", "chrome"];
const base = { skin: "#8A5535", hair: "short", hairColor: "#5A3A22", top: "#0E8A72", bottom: "#C9543A", skirt: false, glasses: false, wheelchair: false, face: 0, under: null, flower: false, lashes: false, hoops: false };
const EXTRAS = [{}, { skirt: true }, { glasses: true }, { wheelchair: true }];
/** Lo más cargado de cada cabeza: con pestañas, aros y flor, y con cada corte debajo del sombrero o del gorro. */
const CUTS = ["ear", "long", "braids"];
const DRESSED = HEADS.flatMap((hair) => (hair === "hat" || hair === "chullo" ? CUTS.map((cut) => ({ hair, under: { cut, color: "#2B1D15" }, lashes: true, hoops: true })) : [{ hair, flower: hair !== "headscarf", lashes: true, hoops: true }]));
const GOLD_HOOP = "M95 42.5";
const drawn = (look, finish = "black") => renderToStaticMarkup(createElement(Hero, { look, finish }));

test("en las tres están las ocho cabezas, la falda, los lentes y la silla de ruedas, y ninguna es igual a otra", () => {
  const seen = new Set();
  for (const figure of [0, 1, 2]) for (const hair of HEADS) for (const extra of EXTRAS) {
    const look = { ...base, figure, hair, ...extra };
    const drawing = drawn(look);
    seen.add(drawing);
    assert.ok(drawing.includes(faceShape(look)), `${figure}, ${hair}: tiene cara`);
    const [plain, own] = [heroShape({ ...base, figure, hair }).join(""), heroShape(look).join("")];
    if (extra.skirt || extra.wheelchair) assert.notEqual(own, plain, `${figure}, ${JSON.stringify(extra)}: cambia la silueta`);
  }
  assert.equal(seen.size, 3 * HEADS.length * EXTRAS.length);
});

test("se copia a la imagen y al video: trazos planos, sin filtros ni imágenes, y no más de 120 piezas", () => {
  for (const figure of [0, 1, 2]) for (const head of [...HEADS.map((hair) => ({ hair })), ...DRESSED]) for (const extra of EXTRAS) for (const finish of FINISHES) {
    const drawing = drawn({ ...base, figure, ...head, ...extra }, finish);
    const what = `${figure}, ${JSON.stringify({ ...head, ...extra })}, ${finish}`;
    assert.doesNotMatch(drawing, /NaN|undefined|url\(|<(image|filter|mask|text|linearGradient|radialGradient)/, what);
    const pieces = drawing.match(/<(path|rect|circle|ellipse)/g).length;
    assert.ok(pieces <= 120, `${what}: ${pieces}`);
  }
  for (const figure of [0, 1, 2]) for (const head of [{}, ...DRESSED]) for (const extra of EXTRAS) for (const d of heroShape({ ...base, figure, ...head, ...extra })) assert.match(d, /^M[-\d\sA-Z.]+Z$/);
});

test("el pelo que asoma debajo del sombrero y del gorro cambia el dibujo y la silueta, con cada corte", () => {
  for (const figure of [0, 1, 2]) for (const hair of ["hat", "chullo"]) for (const wheelchair of [false, true]) {
    const looks = [null, ...CUTS.map((cut) => ({ cut, color: "#2B1D15" }))].map((under) => ({ ...base, figure, hair, wheelchair, under }));
    assert.equal(new Set(looks.map((look) => drawn(look))).size, 4, `${figure}, ${hair}: el dibujo`);
    assert.equal(new Set(looks.map((look) => heroShape(look).join(""))).size, 4, `${figure}, ${hair}: la silueta`);
  }
});

test("las pestañas, los labios y los aros cambian el dibujo y no la silueta, y con pañuelo no hay aros", () => {
  for (const figure of [0, 1, 2]) for (const hair of HEADS) {
    const [plain, lashed] = [false, true].map((lashes) => ({ ...base, figure, hair, face: 1, lashes }));
    const hooped = { ...lashed, hoops: true };
    assert.notEqual(drawn(lashed), drawn(plain), `${figure}, ${hair}`);
    assert.equal(faceShape(lashed), faceShape(plain));
    assert.deepEqual(heroShape(hooped), heroShape(plain));
    assert.equal(drawn(lashed).includes(GOLD_HOOP), false, `${figure}, ${hair}: hay quien no lleva aros`);
    assert.equal(drawn(hooped).includes(GOLD_HOOP), hair !== "headscarf", `${figure}, ${hair}: los aros`);
  }
});

test("la faja de la capa cuelga entre las piernas, y nunca es del color de una piel", () => {
  const tops = new Set(Array.from("abcdefghijklmnopqrstuvwxyz", (letter) => lookOf(`Ana ${letter.repeat(6)}`).top));
  assert.equal(tops.size, 10);
  for (const top of tops) for (const finish of FINISHES) {
    const sash = drawn({ ...base, figure: 1, top }, finish).match(/d="M124 154[^"]*" fill="#(\w{2})(\w{2})(\w{2})"/);
    const [red, green, blue] = sash.slice(1).map((part) => parseInt(part, 16));
    // Toda piel tiene más rojo que verde y más verde que azul
    assert.ok(!(red > green && green > blue), `${top}, ${finish}: ${sash[0]}`);
  }
});

test("el mismo nombre da siempre la misma figura y la misma cara, y con cien nombres salen las tres", () => {
  assert.deepEqual(lookOf(" ÉLIO Tucán"), lookOf("elio tucan"));
  const looks = ["Ana", "Beto", "Cris", "Hugo", "Elio", "Rosa", "Mateo", "Noa", "Omar", "Tomás"].flatMap((name) => ["Tucán", "Cóndor", "Quinua", "Tajibo", "Salar", "Totora", "Lapacho", "Jaguar", "Rojas", "Paz"].map((last) => lookOf(`${name} ${last}`)));
  for (const piece of ["figure", "face"]) for (const which of [0, 1, 2]) {
    const count = looks.filter((look) => look[piece] === which).length;
    assert.ok(count >= 15, `${piece} ${which}: ${count} de 100`);
  }
});

test("entra entre el pie del número y el papel del nombre, con una, dos y tres cifras y con cualquier nombre", () => {
  // La cabeza más alta, un rodete o el pompón del chullo, llega a y = -19 en su papel; los pies van en 326. Una cifra mide 0,7 de su letra.
  for (const middle of [DIAL, ECLIPSE, LOW_ECLIPSE]) for (const digits of [1, 2, 3]) for (const name of ["Lía", "Maximiliana Choquehuanca Suárez"]) for (const hasRole of [false, true]) {
    const { lines, size } = nameOnPlate(name);
    const { width, feet } = standing(lines.length, hasRole);
    const what = `${digits} cifras, ${name}, ${hasRole}`;
    const number = middle.number + 0.35 * numberSize(digits, middle);
    const slack = middle === LOW_ECLIPSE ? 7 : 0;
    assert.ok(feet - (width * 345) / 240 >= number - slack, `${what}: no tapa el número`);
    const plate = CARD.height / 2 + 24 - 21 - lines.length * size * 1.02 - (hasRole ? 18.3 : 0);
    assert.ok(feet <= plate && plate - feet < 12, `${what}: pisa ${feet}, y el papel empieza en ${plate.toFixed(1)}`);
  }
});
