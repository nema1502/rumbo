// El catálogo de la isla: cada lugar y cada opción tiene sus textos en los dos idiomas y su dibujo, elegir no rompe lo
// ya elegido, los montos del auspicio entran en el tope del servidor, y el motor no llega nunca a la puerta.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { APP_DIR, entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { mundo } = await import("../src/i18n/mundo.ts");
const { ICONS } = await import("../src/world/icon-paths.ts");
const { DEFAULT_OPTIONS, PLACES, SPONSOR_LIMIT, amountsFor, placeKey, suggestedAmount } = await import("../src/world/places.ts");
const { ACCENT_IDS, EMBLEM_IDS, PLACE_IDS, THEME_IDS } = await import("../src/world/types.ts");
const { MAX_POOL_USDC } = await import("../src/server/presencia/pozo-evento.ts");

const choiceOf = (place, field) => PLACES[place].choices.find((choice) => choice.field === field);
const chipOf = (place, field, id) => choiceOf(place, field).chips.find((chip) => chip.id === id);

// ---------- Los textos y los dibujos ----------

/** Todas las claves que la pantalla puede pedir de un lugar. */
function keysOf(id) {
  const keys = ["nombre", "corto", "ayuda"].map((text) => placeKey(id, text));
  // En un taller, donde irían las poleras va el kit, y se lo llama como lo que es (place-text.ts).
  if (id === "shirts") keys.push("mundo.lugar.kits.nombre", "mundo.lugar.kits.corto", "mundo.lugar.kits.ayuda");
  for (const choice of PLACES[id].choices) {
    keys.push(placeKey(id, choice.field));
    for (const chip of choice.chips ?? []) keys.push(placeKey(id, choice.field, chip.id));
  }
  return keys;
}

test("cada lugar y cada opción tiene su texto en los dos idiomas, y no sobra ninguno", () => {
  const wanted = PLACE_IDS.flatMap(keysOf).sort();
  for (const lang of ["es", "en"]) {
    const written = Object.keys(mundo[lang]).filter((key) => key.startsWith("mundo.lugar.")).sort();
    assert.deepEqual(written, wanted, lang);
    for (const key of written) assert.ok(mundo[lang][key].trim(), `${lang} ${key} está vacío`);
  }
});

test("los mundos, los colores y las banderas tienen nombre en los dos idiomas", () => {
  const keys = [...THEME_IDS.map((id) => `mundo.tema.${id}`), ...ACCENT_IDS.map((id) => `mundo.color.${id}`), ...EMBLEM_IDS.map((id) => `mundo.bandera.${id}`)];
  for (const key of keys) for (const lang of ["es", "en"]) assert.ok(mundo[lang][key], `${lang} ${key}`);
});

test("cada lugar y cada bandera tiene su dibujo", () => {
  for (const id of [...PLACE_IDS, ...EMBLEM_IDS]) assert.match(ICONS[id], /^M[\d.\s-]/, id);
});

// ---------- Elegir ----------

test("tocar una ficha cambia lo suyo y no toca lo demás", () => {
  const before = structuredClone(DEFAULT_OPTIONS);
  const dinner = chipOf("food", "dinner", "everyone").tap(DEFAULT_OPTIONS);
  assert.deepEqual(dinner, { ...before, food: { meals: ["lunch"], dinner: "everyone" } });
  assert.deepEqual(DEFAULT_OPTIONS, before, "las opciones de siempre no se modifican");
  assert.equal(chipOf("food", "dinner", "everyone").isOn(dinner), true);
  assert.equal(chipOf("food", "dinner", "no").isOn(dinner), false);
});

test("donde se eligen varias, tocar pone y saca, y el orden es siempre el mismo", () => {
  const tap = (id, options) => chipOf("food", "meals", id).tap(options);
  const all = tap("breakfast", tap("snack", DEFAULT_OPTIONS));
  assert.deepEqual(all.food.meals, ["breakfast", "lunch", "snack"]);
  assert.deepEqual(tap("lunch", all).food.meals, ["breakfast", "snack"]);
});

test("el café para todas las personas es no tener tope", () => {
  const capped = chipOf("coffee", "cap", "50").tap(DEFAULT_OPTIONS);
  assert.equal(capped.coffee.cap, 50);
  assert.equal(chipOf("coffee", "cap", "everyone").tap(capped).coffee.cap, null);
});

test("la cantidad de poleras se pregunta solo si son para todas las personas", () => {
  const count = choiceOf("shirts", "count");
  assert.equal(count.when(DEFAULT_OPTIONS), true);
  assert.equal(count.when(chipOf("shirts", "for", "crew").tap(DEFAULT_OPTIONS)), false);
  assert.equal(count.read(count.write(DEFAULT_OPTIONS, 120)), 120);
});

// ---------- El auspicio ----------

test("con todos los lugares llenos, ningún monto que se ofrece pasa el tope del servidor", () => {
  assert.equal(SPONSOR_LIMIT, MAX_POOL_USDC);
  for (const capacity of [10, 30, 60, 99, 120, 200, 300, 1000]) {
    const amounts = amountsFor(capacity);
    assert.ok(amounts.length >= 1 && amounts.length <= 3, `${capacity}: ${amounts}`);
    for (const perPerson of amounts) assert.ok(Math.round(perPerson * 100) * capacity <= MAX_POOL_USDC * 100, `${perPerson} por ${capacity}`);
    assert.ok(amounts.includes(suggestedAmount(capacity)) && suggestedAmount(capacity) <= 1, `el propuesto para ${capacity}`);
  }
});

// ---------- La puerta no es un juego ----------

const SRC = join(APP_DIR, "src");
const ENGINE = join(SRC, "world", "engine");
/** Los import de un archivo, también los que se cargan después con import(). Los de solo tipos no llegan al navegador. */
const IMPORTS = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\bfrom\s*)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

function filesIn(path) {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((name) => filesIn(join(path, name))).filter((file) => /\.tsx?$/.test(file));
}

/** Todo lo que termina cargando quien parte de esos archivos, siguiendo cada import hasta el final. */
function reachableFrom(...roots) {
  const seen = new Set();
  const packages = new Set();
  const pending = roots.flatMap((root) => filesIn(join(SRC, root)));
  while (pending.length > 0) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, still, later] of readFileSync(file, "utf8").matchAll(IMPORTS)) {
      const wanted = still ?? later;
      if (!wanted.startsWith(".") && !wanted.startsWith("@/")) {
        packages.add(wanted.split("/")[0]);
        continue;
      }
      if (!/\.tsx?$/.test(wanted)) continue;
      const target = wanted.startsWith("@/") ? join(SRC, wanted.slice(2)) : join(dirname(file), wanted);
      assert.ok(existsSync(target), `${relative(SRC, file)} importa ${wanted}, que no está`);
      pending.push(target);
    }
  }
  return { files: [...seen], packages };
}

test("ni la puerta ni la credencial cargan el motor", () => {
  const { files, packages } = reachableFrom("app/scan", "components/escaner", "app/p");
  assert.ok(files.includes(join(SRC, "components", "escaner", "Escaner.tsx")), "la prueba sigue los import");
  assert.deepEqual(files.filter((file) => file.startsWith(ENGINE)).map((file) => relative(SRC, file)), []);
  assert.equal(packages.has("three"), false);
});

test("el dibujo no necesita el motor: es lo que queda cuando no hay placa de video", () => {
  const { files, packages } = reachableFrom("world/FlatMap.tsx");
  assert.ok(files.includes(join(SRC, "world", "places.ts")));
  assert.deepEqual(files.filter((file) => file.startsWith(ENGINE)), []);
  assert.equal(packages.has("three"), false);
});
