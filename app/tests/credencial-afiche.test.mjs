// El afiche de fin de año (glow/poster.ts), en lo que se puede probar sin un lienzo: que el título entre entero, que se lea, y que desde las doce
// lo que se comparte de la credencial encendida sea él. Cómo se ve cada persona se miró aparte, en un Chrome, de a dieciséis.
import assert from "node:assert/strict";
import { test } from "node:test";
import "../scripts/lib/componentes.mjs";
import { componente } from "./lib/componente.mjs";
import { aLaVista, dibujar, palabras } from "./lib/dibujar.mjs";

const { AIR, BEYOND, FLOOR, GAP, LEAF, POSTER, VEILS, titleOf } = await import("../src/components/pass/glow/poster.ts");
const { emWidth } = await import("../src/lib/em-width.ts");

test("el nombre del evento va entero y lo más grande que entre, sea corto o larguísimo", () => {
  assert.deepEqual(titleOf("La puerta del 2027").lines, ["La puerta", "del 2027"]);
  const names = ["2027", "Nochevieja", "Año Nuevo", "La puerta del 2027", "NYE", "Fiesta de fin de año de la comunidad de Stellar en Santa Cruz", "La última cena del año en lo de los Gutiérrez Villarroel", "Supercalifragilísticoespialidoso"];
  for (const name of names) {
    const { lines, size } = titleOf(name);
    assert.equal(lines.join(" "), name);
    assert.ok(lines.length <= 3 && size <= 220 && size >= 44, `${name}: ${size}`);
    assert.ok(Math.max(...lines.map(emWidth)) * size <= 920, `${name} se sale de los costados`);
    assert.ok(lines.length * size * 0.9 <= 333, `${name} pisa lo de abajo`);
  }
  // Con una palabra más larga que las demás no se parte en renglones de más
  assert.deepEqual(titleOf("  Feliz   año ").lines.join(" "), "Feliz año");
});

const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
const linear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const luminance = (rgb) => rgb.map(linear).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);

test("lo que se lee va sobre lo negro, y se lee: ni la luz más clara del otro lado llega hasta ahí", () => {
  const alphaOf = (color) => Number(/([\d.]+)\)$/.exec(color)[1]);
  const [brightest] = BEYOND.stops.map(([, color]) => channels(color)).sort((a, b) => luminance(b) - luminance(a));
  const left = (1 - alphaOf(FLOOR.stops[1])) * (1 - alphaOf(VEILS.below.stops[1]));
  const behind = brightest.map((value) => value * left);
  // Lo más apagado que se escribe: crema, al 76 %
  const letters = channels("#fff7ec").map((value, i) => value * 0.76 + behind[i] * 0.24);
  const contrast = (luminance(letters) + 0.05) / (luminance(behind) + 0.05);
  assert.ok(contrast >= 7, contrast.toFixed(1));
  assert.ok(FLOOR.until < 1216 - 20, "lo negro ya llegó cuando empieza el nombre");
});

test("la puerta queda adentro del afiche: el hueco, y la luz que se derrama en cada hoja hasta apagarse", () => {
  assert.deepEqual([POSTER.width, POSTER.height], [1080, 1920]);
  assert.ok(GAP + LEAF.at(-1)[0] < POSTER.width / 2, "los bordes son negros");
  assert.equal(LEAF.at(-1)[1], "#000000");
  for (const list of [BEYOND.stops, LEAF]) list.reduce(([before], now) => (assert.ok(now[0] > before), now));
  assert.ok(BEYOND.y < AIR.y + AIR.reach);
});

/** Lo que la credencial encendida le da a la ventana de compartir (glow/useStory.ts). */
function makerOf(poster) {
  let maker;
  const log = [];
  const sheet = { toBlob: (done) => done(new Blob(["x"])) };
  const card = componente("components/pass/glow/GlowCard.tsx", {
    "./useStory.ts": { useStory: (made) => ((maker = made), { isOpen: false }) },
    "./glow.ts": { mountGlow: async () => null },
    "./film.ts": { filmStory: async () => (log.push("video"), {}) },
    "./story.ts": { paintStory: async () => (log.push("credencial"), sheet), sealIn: () => null, storyFile: async () => ({ name: "rumbo.jpg" }) },
    "./poster.ts": { paintPoster: async ({ words }) => (log.push(`afiche de ${words.name}`), {}), flatten: () => sheet },
    "../midnight/PosterFigure.tsx": { PosterFigure: "PosterFigure", figureIn: () => ({}) },
    "../wardrobe/saving.ts": { startFinish: () => "black" },
    "@/components/scene/BrowserTint.tsx": { BrowserTint: "BrowserTint" },
    "@/components/scene/camera.ts": { isStill: () => false, tick() {} },
    "@/i18n/client.tsx": { useT: () => (key) => key },
    "@/world/FlatMap.tsx": { FlatMap: "FlatMap" },
  });
  globalThis.document = { activeElement: null, body: null };
  const tree = card.render("GlowCard", { look: { theme: "orbit", accent: "yellow", emblem: "star", logoUrl: null }, places: [], others: 8, place: 9, hour: 22, glow: [1, 0, 0, 0, 0], words: { event: "La puerta del 2027", date: "", time: "", lead: "", number: "9", name: "Beto Mejía" }, lead: "", poster });
  const find = (node, type) => (!node || typeof node !== "object" ? undefined : node.type === type ? node : [node.props?.children].flat(Infinity).map((child) => find(child, type)).find(Boolean));
  const figure = find(tree, "PosterFigure");
  if (figure) figure.props.place.current = {};
  return { maker, log, figure };
}

test("desde las doce, la credencial encendida comparte el afiche, y sin video: empezaría con otra imagen", async (t) => {
  t.after(() => delete globalThis.document);
  let words = null;
  const { maker, log, figure } = makerOf({ current: () => words });
  assert.ok(figure);
  const before = await maker.picture();
  assert.deepEqual([log, before.isPoster], [["credencial"], undefined]);
  assert.equal(maker.isCurrent(before), true);
  words = { name: "Beto Mejía" };
  assert.equal(maker.isCurrent(before), false, "sonaron las doce: la que se había armado ya no va");
  const after = await maker.picture();
  assert.deepEqual([log.at(-1), after.isPoster, after.file.name], ["afiche de Beto Mejía", true, "rumbo.jpg"]);
  assert.equal(maker.isCurrent(after), true);
  assert.equal(await maker.film(after, new AbortController().signal, () => {}), null);
  assert.ok(!log.includes("video"));
});

test("en los demás eventos la imagen es la de siempre, y no hay ninguna figura de más en la página", async (t) => {
  t.after(() => delete globalThis.document);
  const { maker, log, figure } = makerOf(undefined);
  assert.equal(figure, undefined);
  const picture = await maker.picture();
  assert.deepEqual([log, maker.isCurrent(picture)], [["credencial"], true]);
});

test("en la pantalla de las doce casi no hay nada que leer, y toda ella es el botón que devuelve el QR", async (t) => {
  Object.assign(globalThis, { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }) });
  t.after(() => ["innerWidth", "innerHeight", "matchMedia"].forEach((name) => delete globalThis[name]));
  const { Twelve } = await import("../src/components/pass/midnight/Twelve.tsx");
  const layer = { canvas: {}, x: 0, y: 0, width: 10, height: 10 };
  const side = { dark: layer, lit: layer };
  const layers = { sparks: layer, digits: [0, 1, 2, 3].map(() => ({ gold: layer, hot: layer })), cloth: side, body: side, hangs: 925, feet: 1576, isSeated: false, title: layer, glint: layer, facts: layer };
  const seen = (since, lang, extra = {}) => dibujar(Twelve, { layers, facts: layer, since, isLate: since > 14, clock: () => since, year: 2027, file: null, onLeave() {}, ...extra }, lang);
  assert.deepEqual(aLaVista(seen(-12, "es")), ["10", "Levantalo"]);
  assert.deepEqual(aLaVista(seen(-3.5, "en")), ["4", "Hold it up"]);
  for (const lang of ["es", "en"]) assert.ok(palabras(seen(-12, lang)) <= 3);
  const after = seen(60, "es", { file: {} });
  assert.deepEqual(aLaVista(after), ["Guardar"], "donde no se puede compartir, se guarda");
  assert.match(after, /<button type="button" class="twelve-back" aria-label="Mostrar mi QR"/);
  assert.match(after, /role="img" aria-label="Tu afiche de esta noche\. No lleva tu QR\."/);
});
