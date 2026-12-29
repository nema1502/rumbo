// Lo que se ve de lejos en la puerta: el nombre tan grande como entre, y cuántas personas hay adentro. Sin pantalla y sin red.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib/entorno.mjs";
import { dibujar } from "./lib/dibujar.mjs";
import { styleSheet } from "./lib/hoja-de-estilos.mjs";

const { Tally } = await import("../src/components/escaner/Tally.tsx");
const { emWidth, firstName } = await import("../src/lib/em-width.ts");
const { stationCount } = await import("../src/lib/escaner-conteo.ts");
const { GATE_STATION, revocationTag } = await import("../src/lib/escaner-api.ts");

// ---------- El nombre ----------

test("un nombre corto ocupa menos que uno largo, y los acentos no lo agrandan", () => {
  assert.ok(emWidth("Lía") < emWidth("Mar") && emWidth("Mar") < emWidth("Wilhelmina"));
  assert.equal(emWidth("María"), emWidth("Maria"));
  assert.equal(emWidth("Ñusta"), emWidth("Nusta"));
  assert.ok(emWidth("明美") > emWidth("Ma"), "una letra de otra escritura ocupa el cuerpo entero");
});

test("en la fila se dice el primer nombre", () => {
  assert.equal(firstName("  María Fernanda Gutiérrez Suárez de la Barra "), "María");
  assert.equal(firstName("Lía"), "Lía");
});

// ---------- Cuántos hay adentro ----------

const HOUR = "2026-12-29T13:00:00Z";
const pass = (id, more = {}) => ({ id, name: id, benefits: [], checkedInAt: null, redeemed: {}, ...more });
const read = (usage) => new Map(Object.entries(usage).map(([id, more]) => [id, { checkedInAt: null, redeemed: {}, ...more }]));

test("la puerta suma a quien el servidor ya contó y a quien leyó este celular, una sola vez cada persona", () => {
  const passes = [pass("a", { checkedInAt: HOUR }), pass("b"), pass("c", { checkedInAt: HOUR })];
  const count = (usage) => stationCount({ station: GATE_STATION, passes }, read(usage));
  assert.deepEqual(count({}), { kind: "inside", value: 2 });
  assert.equal(count({ b: { checkedInAt: HOUR } }).value, 3, "sube en la misma lectura, sin esperar al servidor");
  assert.equal(count({ a: { checkedInAt: HOUR }, c: { checkedInAt: HOUR } }).value, 2, "la que ya estaba no suma otra vez");
  assert.equal(count({ nueva: { checkedInAt: HOUR } }).value, 3, "se inscribió después de abrir el puesto");
  assert.equal(count({ b: { redeemed: { polera: HOUR } } }).value, 2, "un canje no es una entrada");
});

test("una credencial dada de baja no se cuenta aunque este celular la haya leído", () => {
  const station = { ...GATE_STATION, revoked: [revocationTag("gate", "x")] };
  assert.equal(stationCount({ station, passes: [] }, read({ x: { checkedInAt: HOUR } })).value, 0);
});

test("una mesa cuenta lo que entregó, y un stand, sus visitas", () => {
  const table = { id: "polera", kind: "benefit", name: "Polera", place: null };
  const passes = [pass("a", { checkedInAt: HOUR, redeemed: { polera: HOUR } }), pass("b", { checkedInAt: HOUR })];
  assert.deepEqual(stationCount({ station: table, passes }, read({ b: { redeemed: { polera: HOUR } } })), { kind: "handed", value: 2 });
  const stand = { id: "s1", kind: "stand", name: "Acme", place: null };
  assert.deepEqual(stationCount({ station: stand, passes: [pass("a", { visited: { s1: HOUR } })] }, read({ b: { visited: { otro: HOUR } } })), { kind: "visits", value: 1 });
});

// ---------- El pie de la puerta ----------

test("con cien personas adentro, el número, su palabra y el botón entran en el renglón de cualquier celular, y el botón no se parte", () => {
  const { styleOf, pixels } = styleSheet("app/scan/scan.css");
  /** Medidas en Chrome: "adentro" y "Buscar" con la letra que llevan ahí, y cada cifra, en partes de su cuerpo. */
  const [LABEL, SEARCH, FIGURE] = [82, 64, 0.53];
  for (const [width, height] of [[320, 568], [360, 640], [360, 800], [375, 812], [390, 844], [430, 932]]) {
    const screen = { width, height };
    const { "--gap": gap, "--cifras": most } = styleOf([".esc-pantalla"], screen);
    const [foot, count, button] = [".esc-pie", ".esc-cuenta", ".esc-pie .boton"].map((one) => styleOf([one], screen));
    assert.deepEqual([button.flex, button["overflow-wrap"]], ["none", "normal"]);
    const px = (value, vars = {}) => pixels(value, vars, screen);
    const search = SEARCH + 2 * px(button["padding-inline"]) + 2;
    for (const value of [7, 128, 999]) {
      const wide = /--wide:([\d.]+)/.exec(dibujar(Tally, { count: { kind: "inside", value } }))[1];
      const size = px(styleOf([".esc-cuenta b"], screen)["font-size"], { ...count, "--gap": gap, "--wide": wide, ...(most ? { "--cifras": most } : {}) });
      const used = String(value).length * FIGURE * size + px(count.gap) + LABEL + px(foot.gap) + search;
      assert.ok(used <= width - 2 * px(gap), `${value} en ${width}x${height}: ocupa ${Math.round(used)}`);
      assert.ok(size >= 40, `${value} en ${width}x${height}: el número sigue siendo lo más grande, ${Math.round(size)} px`);
    }
  }
});
