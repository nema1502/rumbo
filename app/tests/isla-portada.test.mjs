// La isla de la portada sale de la app: si alguien cambia el dibujo y no la vuelve a sacar, esta prueba lo dice. También
// cuida que la portada siga siendo liviana, que muestre la misma isla que pone la app con un toque, y que lo que promete en
// chico (la cuenta, los lugares que se tocan, los dos idiomas) sea lo que se ve.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { servedText } from "../scripts/copiar-sitio.mjs";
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

test("son las islas que pone la app con un toque", async () => {
  const { TEMPLATE_WORLDS } = await import("../src/world/templates.ts");
  for (const [id, { look, places }] of Object.entries(LANDING_ISLANDS)) assert.deepEqual({ look, places }, { look: TEMPLATE_WORLDS[id].look, places: [...TEMPLATE_WORLDS[id].places] }, id);
});

test("cada lugar que se puede tocar tiene su caja y cuenta lo suyo en los dos idiomas", () => {
  const texts = /const TEXTOS = (\{[\s\S]*?\n\});/.exec(read("isla.js"))[1];
  const { es, en } = vm.runInNewContext(`(${texts})`);
  assert.deepEqual(Object.keys(es), Object.keys(en));
  for (const id of new Set(Object.values(islands).flatMap(placesIn))) for (const lang of [es, en]) for (const text of lang[id]) assert.ok(text.trim(), id);
  for (const [island, markup] of Object.entries(islands)) {
    const boxes = [...markup.matchAll(/class="isla-lugar" data-lugar="(\w+)" data-caja="([^"]+)"/g)];
    assert.deepEqual(boxes.map(([, id]) => id).sort(), placesIn(markup), island);
    for (const [, id, box] of boxes) {
      const [left, top, width, height] = box.split(" ").map(Number);
      assert.ok(left >= 0 && top >= 0 && left + width <= 100 && top + height <= 100 && width > 5 && height > 5, `${island}, ${id}: ${box}`);
    }
  }
  for (const id of Object.keys(LANDING_ISLANDS)) assert.match(page, new RegExp(`name="tipo" value="${id}"`));
});

test("los botones de armar dicen lo mismo que hacen: cualquier evento hasta que se elige uno, y sin JavaScript también se puede elegir", () => {
  const [, shown] = /class="isla-dibujo" data-tipo="(\w+)"/.exec(page);
  const links = [...page.matchAll(/<a [^>]*href="([^"]+)"[^>]* data-armar[ >]/g)].map(([, href]) => href);
  assert.deepEqual([...new Set(links)], ["/armar"], "nadie eligió todavía: van a elegir qué armar");
  assert.equal(links.length, 4, "la portada, el que queda a mano, y el botón y la isla del final");
  assert.deepEqual([...new Set([...page.matchAll(/<span data-tipo>(\w+)<\/span>/g)].map(([, name]) => name))], ["evento", "event"]);
  // Al elegir uno, isla.js les pone ese tipo, y lleva su isla a las demás escenas: de día, de noche y sin armar
  const script = read("isla.js");
  assert.ok(script.includes('for (const enlace of document.querySelectorAll("a[data-armar]")) enlace.setAttribute("href", `/armar?tipo=${tipo}`);'));
  const [, scenes] = /const SUS_ISLAS = (\[.*\]);/.exec(script);
  for (const [where, which] of JSON.parse(scenes)) {
    const [holder] = where.split(" ");
    assert.ok(page.includes(`class="${holder.slice(1)}"`), where);
    for (const id of Object.keys(LANDING_ISLANDS)) assert.ok(existsSync(join(SITE, "assets", "viaje", `isla-${id}${which}.svg`)), `isla-${id}${which}.svg`);
  }
  const [, form] = /(<form class="isla-tipos" action="\/armar"[\s\S]*?<\/form>)/.exec(page);
  assert.deepEqual([...form.matchAll(/name="tipo" value="(\w+)" aria-pressed="(\w+)"/g)].map(([, id, isOn]) => [id, isOn]), Object.keys(LANDING_ISLANDS).map((id) => [id, String(id === shown)]));
});

test("la página de armar abre con la isla que la persona tocó: las de la primera pantalla y las de los cuatro cielos", async () => {
  const { default: build } = await import("../src/app/armar/page.tsx");
  // Es una dirección corta: lleva a la de verdad con un aviso de Next, que dice adónde.
  const leadsTo = async (query) => {
    const { digest } = await build({ searchParams: Promise.resolve(query) }).then(() => assert.fail("no lleva a ningún lado"), (notice) => notice);
    return digest.split(";")[2];
  };
  const tapped = [...page.matchAll(/href="\/armar\?tipo=([\w-]+)"/g)].map(([, id]) => id);
  assert.equal(tapped.length, 4);
  for (const id of new Set([...tapped, ...Object.keys(LANDING_ISLANDS)])) {
    assert.match(await leadsTo({ tipo: id }), new RegExp(`=${id}$`), `/armar?tipo=${id} se olvida de la isla elegida`);
    assert.equal(await leadsTo({ plantilla: id }), await leadsTo({ tipo: id }));
  }
  assert.doesNotMatch(await leadsTo({}), /=/, "sin elegir, se elige ahí");
});

test("los colores que usa el dibujo están todos, y la isla no trae nada de afuera", () => {
  const css = read("isla.css");
  const used = new Set(Object.values(islands).flatMap((markup) => [...markup.matchAll(/var\((--w-[\w-]+)\)/g)].map(([, name]) => name)));
  assert.ok(used.size > 20);
  for (const name of used) assert.ok(css.includes(`${name}:`), name);
  for (const text of [css, ...Object.values(islands)]) assert.doesNotMatch(text, /https?:|url\((?!#)|<image|<script/);
});

test("abrir la portada pesa poco, y las otras dos islas se bajan recién después", () => {
  const weigh = (...names) => names.reduce((sum, name) => sum + gzipSync(servedText(SITE, name)).length, 0);
  assert.ok(weigh("isla.css", "islas.js", "isla.js") < 30_000, "la isla sola");
  assert.doesNotMatch(page, /islas\.js"/);
  assert.ok(weigh("index.html", "rumbo.js", "isla.js", "viaje.js") < 70_000, "la página entera, con sus estilos adentro y sin los dibujos de las escenas");
});
