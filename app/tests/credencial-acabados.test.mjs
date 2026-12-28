// Los tres acabados de la credencial del final (components/pass/glow/finish.ts): que todo se lea en cualquiera, a cualquier hora y con el
// color de cualquier evento; que el navegador recuerde el elegido; y que las fichas digan su nombre sin sumar una palabra a la vista.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";
import { styleSheet } from "./lib/hoja-de-estilos.mjs";

const { FINISHES, dressOf, keepFinish, keptFinish } = await import("../src/components/pass/glow/finish.ts");
const { eventOnCard } = await import("../src/components/pass/glow/layout.ts");
const { ACCENTS } = await import("../src/world/flat/palette.ts");
const { pase } = await import("../src/i18n/pase.ts");

/** Al amanecer, a la mañana, a la tarde, al atardecer y de noche. */
const HOURS = [6.4, 9, 15, 18, 22];
const looks = FINISHES.flatMap((finish) => HOURS.flatMap((hour) => Object.keys(ACCENTS).map((accent) => ({ finish, hour, accent, dress: dressOf(finish, hour, accent) }))));

const shine = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (one, other) => {
  const [high, low] = [shine(one), shine(other)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
};

test("en los tres acabados, a cualquier hora y con cualquier color, se lee todo", () => {
  assert.equal(looks.length, 3 * 5 * 6);
  for (const { finish, hour, accent, dress } of looks) {
    const reads = (what, ink, paper, least) => assert.ok(contrast(ink, paper) >= least, `${finish}, ${hour} h, ${accent}, ${what}: ${contrast(ink, paper).toFixed(2)}`);
    // El título y los enlaces van sobre el cielo de afuera, y donde lo cruza un rayo lo apartan con ese mismo color (glow.css)
    const ink = dress.light === "night" ? "#fff7ec" : "#0f1c2e";
    reads("el título", ink, dress.sky[0], 4.5);
    reads("los datos", dress.ink, dress.edge, 4.5);
    reads("el nombre", dress.tag.ink, dress.tag.paper, 7);
    if (finish !== "color") for (const ground of dress.ground) reads("el número", dress.stamp[1], ground, 4.5);
  }
});

test("los botones de la negra se leen", () => {
  const { styleOf } = styleSheet("components/pass/glow/glow.css");
  const { background, color } = styleOf(['.glow[data-finish="black"] .boton-primario'], { width: 390, height: 844 });
  assert.ok(contrast(background, color) >= 7);
});

test("la negra es negra, y su hora está en el resplandor", () => {
  const skies = HOURS.map((hour) => dressOf("black", hour, "orange").sky);
  for (const [far, ...glow] of skies) {
    assert.ok(shine(far) < 0.004, far);
    assert.deepEqual(glow.map(shine), glow.map(shine).sort((a, b) => a - b), "de afuera hacia adentro, cada vez más luz");
  }
  assert.equal(new Set(skies.map((sky) => sky[3])).size, HOURS.length);
});

const kept = new Map();
beforeEach(() => {
  kept.clear();
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
});

test("de entrada sale la negra, y después la que eligió", () => {
  assert.equal(keptFinish(), "black");
  for (const finish of FINISHES) {
    keepFinish(finish);
    assert.equal(keptFinish(), finish);
  }
  for (const key of kept.keys()) kept.set(key, "de otra versión");
  assert.equal(keptFinish(), "black");
  globalThis.localStorage = { getItem: () => { throw new Error("cerrado"); }, setItem: () => { throw new Error("cerrado"); } };
  keepFinish("chrome");
  assert.equal(keptFinish(), "black", "si no deja guardar, no se rompe nada");
});

test("las fichas tienen nombre en los dos idiomas, y a la vista ninguna palabra", () => {
  const names = ["pase.acabado", ...FINISHES.map((finish) => `pase.acabado.${finish}`)];
  for (const lang of ["es", "en"]) {
    const said = names.map((name) => pase[lang][name]);
    assert.equal(new Set(said.filter(Boolean)).size, names.length, lang);
    const picked = [];
    const picker = componente("components/pass/glow/FinishPicker.tsx", { "@/i18n/client.tsx": { useT: () => (key) => pase[lang][key] } });
    const drawn = nodes(picker.render("FinishPicker", { picked: "color", accent: "yellow", hour: 9, onPick: (finish) => picked.push(finish) }));
    assert.deepEqual(drawn.flatMap(({ props }) => [props.children].flat(Infinity)).filter((child) => typeof child === "string"), []);
    const chips = drawn.filter(({ type }) => type === "input");
    assert.deepEqual([drawn[0].props["aria-label"], ...chips.map(({ props }) => props["aria-label"])], said);
    assert.deepEqual(chips.map(({ props }) => props.checked), [false, true, false]);
    for (const { props } of chips) props.onChange();
    assert.deepEqual(picked, FINISHES);
  }
});

test("el pulgar las alcanza: miden 44 o más de lado", () => {
  const { styleOf } = styleSheet("components/pass/glow/glow.css");
  const { width, height } = styleOf([".glow-finish"], { width: 360, height: 640 });
  for (const side of [width, height]) assert.ok(parseFloat(side) >= 44, side);
});

test("un nombre de evento largo va más chico, y no llega a lo que se lee sobre el número", () => {
  assert.equal(eventOnCard("Hackatón de muestra").size, 22);
  for (const name of ["Taller de contratos inteligentes para principiantes", "Encuentro de la comunidad de Santa Cruz"]) {
    const { lines, size } = eventOnCard(name);
    assert.equal(lines.join(" "), name);
    assert.ok(19 + lines.length * size * 1.06 < 86, `${name}: ${lines.length} renglones de ${size}`);
  }
});

test("los dos sombreadores conocen los acabados por el mismo orden que las fichas", () => {
  assert.deepEqual([...FINISHES], ["black", "color", "chrome"]);
  const light = readFileSync(new URL("../src/components/pass/glow/light.glsl.ts", import.meta.url), "utf8");
  assert.match(light, /#define BLACK \(uFinish < \.5\)/);
  assert.match(light, /#define CHROME \(uFinish > 1\.5\)/);
});
