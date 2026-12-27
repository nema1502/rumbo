// La isla de la portada sale de la app: si alguien cambia el dibujo y no la vuelve a sacar, esta prueba lo dice. También
// cuida que la portada siga siendo liviana, que muestre la misma isla que pone la app con un toque, y que lo que promete en
// chico (la cuenta, los lugares que se tocan, los dos idiomas) sea lo que se ve.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { LANDING_ISLANDS, isOnLand, landingFiles } from "../scripts/isla-portada.mjs";
import { coastline } from "../src/world/flat/coast.ts";
import { APP_DIR, entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const SITE = join(APP_DIR, "..", "site");
const read = (name) => readFileSync(join(SITE, name), "utf8").replaceAll("\r\n", "\n");

/** Las tres islas como las tiene el navegador: una en la página y las otras dos en islas.js. */
const page = read("index.html");
const browser = {};
vm.runInNewContext(read("islas.js"), { window: browser });
const islands = { hackaton: /<!-- isla -->([\s\S]*?)<!-- \/isla -->/.exec(page)[1], ...browser.RUMBO_ISLAS };
const count = (markup, className) => markup.split(`class="${className}"`).length - 1;
const placesIn = (markup) => [...markup.matchAll(/data-lugar="(\w+)"/g)].map(([, id]) => id).sort();

test("lo que está en site/ es la isla de hoy: si no, node scripts/isla-portada.mjs", () => {
  for (const [name, text] of Object.entries(landingFiles())) assert.ok(read(name) === text.replaceAll("\r\n", "\n"), `site/${name} quedó viejo`);
});

test("hay una persona por cada lugar del cupo: las que ya entraron y las que esperan", () => {
  for (const [id, { capacity, entered, places }] of Object.entries(LANDING_ISLANDS)) {
    assert.equal(count(islands[id], "isla-persona"), entered, id);
    assert.equal(count(islands[id], "isla-espera"), capacity - entered, id);
    assert.equal(/data-libres="([^"]+)"/.exec(islands[id])[1].split(",").length, capacity - entered, `${id}: no hay lugar para todos`);
    assert.deepEqual(placesIn(islands[id]), ["gate", ...places].sort(), id);
  }
  const { capacity, entered } = LANDING_ISLANDS.hackaton;
  assert.match(page, new RegExp(`id="isla-adentro">${entered}</b>[\\s\\S]*?class="isla-cupo">${capacity}<`), "la cuenta escrita en la página no es la de la isla");
});

test("nadie se para en el agua: ni quienes ya entraron ni quienes van a entrar", () => {
  for (const [id, { places }] of Object.entries(LANDING_ISLANDS)) {
    const coast = coastline(places, 0, 84);
    const standing = [...islands[id].matchAll(/class="isla-persona" data-y="([-\d.]+)"><path d="M([-\d.]+)/g)].map(([, y, x]) => ({ x: Number(x), y: Number(y) }));
    const free = /data-libres="([^"]+)"/.exec(islands[id])[1].split(",").map((spot) => spot.split(" ").map(Number)).map(([x, y]) => ({ x, y }));
    assert.equal(standing.length + free.length, LANDING_ISLANDS[id].capacity, id);
    for (const spot of [...standing, ...free]) assert.ok(isOnLand(spot, coast), `${id}: ${spot.x} ${spot.y}`);
  }
});

test("son las islas que pone la app con un toque", { skip: !existsSync(join(APP_DIR, "src", "world", "templates.ts")) }, async () => {
  const { TEMPLATE_WORLDS } = await import("../src/world/templates.ts");
  for (const [id, { look, places }] of Object.entries(LANDING_ISLANDS)) assert.deepEqual({ look, places }, { look: TEMPLATE_WORLDS[id].look, places: [...TEMPLATE_WORLDS[id].places] }, id);
});

test("cada lugar que se puede tocar tiene su caja y cuenta lo suyo en los dos idiomas", () => {
  const texts = /const TEXTOS = (\{[\s\S]*?\n\});/.exec(read("isla.js"))[1];
  const { es, en } = vm.runInNewContext(`(${texts})`);
  assert.deepEqual(Object.keys(es), Object.keys(en));
  for (const id of new Set(Object.values(islands).flatMap(placesIn))) {
    assert.equal(browser.RUMBO_LUGARES[id].length, 4, id);
    for (const lang of [es, en]) for (const text of lang[id]) assert.ok(text.trim(), id);
  }
  for (const id of Object.keys(LANDING_ISLANDS)) assert.match(page, new RegExp(`name="tipo" value="${id}"`));
});

test("los botones de armar llevan a la isla que está a la vista, y sin JavaScript también se puede elegir otra", () => {
  const [, shown] = /class="isla-dibujo" data-tipo="(\w+)"/.exec(page);
  const links = [...page.matchAll(/<a [^>]*href="([^"]+)"[^>]* data-armar[ >]/g)].map(([, href]) => href);
  assert.deepEqual([...new Set(links)], [`/armar?tipo=${shown}`]);
  assert.equal(links.length, 3, "la portada, el que queda a mano y el final");
  const [, form] = /(<form class="isla-tipos" action="\/armar"[\s\S]*?<\/form>)/.exec(page);
  assert.deepEqual([...form.matchAll(/name="tipo" value="(\w+)" aria-pressed="(\w+)"/g)].map(([, id, isOn]) => [id, isOn]), Object.keys(LANDING_ISLANDS).map((id) => [id, String(id === shown)]));
});

const buildPage = join(APP_DIR, "src", "app", "armar", "page.tsx");
test("la página de armar abre con la isla que la persona tenía a la vista", { skip: !existsSync(buildPage) }, async () => {
  const { default: build } = await import("../src/app/armar/page.tsx");
  for (const id of Object.keys(LANDING_ISLANDS)) {
    // Es una dirección corta: lleva a la de verdad con un aviso de Next, que dice adónde.
    const opensWithIt = ({ digest }) => new RegExp(`=${id}\\b`).test(digest);
    await assert.rejects(build({ searchParams: Promise.resolve({ tipo: id }) }), opensWithIt, `/armar?tipo=${id} se olvida de la isla elegida`);
  }
});

test("los colores que usa el dibujo están todos, y la isla no trae nada de afuera", () => {
  const css = read("isla.css");
  const used = new Set(Object.values(islands).flatMap((markup) => [...markup.matchAll(/var\((--w-[\w-]+)\)/g)].map(([, name]) => name)));
  assert.ok(used.size > 20);
  for (const name of used) assert.ok(css.includes(`${name}:`), name);
  for (const text of [css, ...Object.values(islands)]) assert.doesNotMatch(text, /https?:|url\((?!#)|<image|<script/);
});

test("abrir la portada pesa poco", () => {
  const weigh = (...names) => names.reduce((sum, name) => sum + gzipSync(read(name)).length, 0);
  assert.ok(weigh("isla.css", "islas.js", "isla.js") < 30_000, "la isla sola");
  assert.ok(weigh("index.html", "styles.css", "isla.css", "viaje.css", "rumbo.js", "islas.js", "isla.js", "viaje.js") < 85_000, "la página entera, sin los dibujos de las escenas");
});
