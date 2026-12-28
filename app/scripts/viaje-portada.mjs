// Los dibujos de las escenas de la portada, sacados de los mismos componentes que los dibujan en la app. Si allá cambia el
// personaje, la gente del auspicio, el farol o una isla, se vuelven a sacar:
//
//   node scripts/viaje-portada.mjs
//
// Deja esto en site/, y nada se edita a mano:
//   assets/viaje/isla-*.svg    la isla de cada tipo de evento: de día; -noche, abajo de los faroles; y -por-armar, la que espera al final
//   assets/viaje/gente-*.svg   las 35 personas del taller en sus monedas, una fila por archivo: así llegan de a una fila. Las -ancha-*
//                              son la misma gente en tres filas largas, para una pantalla ancha
//   assets/viaje/lia.svg       la persona que hace el recorrido, quieta
//   assets/viaje/farol.svg     un voto: arriba son todos iguales
//   assets/viaje/qr-*.svg      el QR de la credencial, que abre de verdad el evento de muestra: se lo puede leer con un celular
//   index.html                 lo que va entre las marcas <!-- lia -->, que se mueve por partes, y <!-- faroles -->: dónde flota cada uno
//
// Son SVG sueltos porque así se bajan recién cuando se acerca su escena y no suman nada a la página. No usa la red ni levanta la
// app, y da siempre lo mismo: tests/viaje-portada.test.mjs avisa si algo quedó viejo. La isla de la primera pantalla, que se
// toca, sale aparte: scripts/isla-portada.mjs. Cómo se acomoda y se mueve cada escena está en site/viaje.css y site/viaje.js.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import qrcode from "qrcode-generator";
import { createElement } from "react";
import { LANDING_ISLANDS, SITE, between, draw, withWarmLight } from "./isla-portada.mjs";

const { Person } = await import("../src/components/scene/Person.tsx");
const { eventColors } = await import("../src/components/scene/event-colors.ts");
const { PaidCrowd } = await import("../src/components/sponsor/PaidCrowd.tsx");
const { Lantern } = await import("../src/components/voto/Lantern.tsx");
const { lanternSky } = await import("../src/components/voto/lantern-sky.ts");
const { FlatMap } = await import("../src/world/FlatMap.tsx");
const { TEMPLATE_WORLDS } = await import("../src/world/templates.ts");

/** Quien hace el recorrido. Su nombre es inventado, y es la semilla: en la app, la misma persona se ve igual. */
export const TRAVELLER = "Lía Cóndor";

/** El taller del 22 de agosto, contado persona por persona: es lo que dice la página del auspicio que enlaza la portada. */
export const WORKSHOP = { signedUp: 49, cameIn: 35, amount: "1" };

/** Los mundos que se eligen en la escena 6: los tres de la primera pantalla y un DevFest. Cada uno se puede armar así de verdad. */
export const ISLANDS = {
  ...LANDING_ISLANDS,
  devfest: { look: TEMPLATE_WORLDS.devfest.look, places: TEMPLATE_WORLDS.devfest.places, capacity: 90, entered: 52 },
};

/** Cuánto lugar tiene la foto del taller en una pantalla ancha. En un celular es el de la app. */
const WIDE_ROOM = { width: 1000, height: 340, most: 100 };

/** Adónde lleva el QR en cada idioma. */
const SAMPLE = { es: "https://rumbo-eventos.vercel.app/e/hackaton-de-la-comunidad", en: "https://rumbo-eventos.vercel.app/e/community-hackathon" };

/** Cuántos faroles hay en el cielo de la portada antes de que alguien suelte el suyo, y en cuántas tandas suben. */
const LANTERNS = 23, GROUPS = 4;

const TIP = "#e8541e";
const { "--event": RIBBON } = eventColors({ accent: "orange" });

/** Un dibujo suelto no tiene la hoja de estilos de la app: lo que allá pinta una clase, acá va escrito en cada trazo. */
const PAINT = {
  "person-shadow": 'fill="#0f1c2e" opacity=".24"',
  "person-ribbon": `stroke="${RIBBON}"`,
  "person-laugh": 'visibility="hidden"',
  "crowd-face": 'fill="#f5c451"',
  "crowd-edge": 'fill="#d49a25"',
  "crowd-rim": 'fill="none" stroke="#d49a25" opacity=".6"',
  "crowd-amount": 'fill="#0f1c2e" font-family="sans-serif" font-weight="800" text-anchor="middle"',
  // Una luz amarilla y transparente, sobre el azul de la noche se ve gris. Naranja, alumbra.
  "lantern-halo": 'fill="#ff7a2e" opacity=".17"',
  "lantern-paper": 'fill="#f0a04b"',
  "lantern-warm": 'fill="#ffc766"',
  "lantern-core": 'fill="#fff3d2"',
  "lantern-ribs": 'fill="none" stroke="#b96a24" stroke-width="2.4" opacity=".5"',
  "lantern-rim": 'fill="#8f5b3a"',
  "lantern-flame": 'fill="#fff3d2"',
};

/** El dibujo listo para guardarse en un archivo: con sus colores, y sin las marcas que solo le sirven a la app. */
function alone(markup) {
  return markup
    .replaceAll("var(--marca-punta)", TIP)
    .replace(/ class="([\w -]+)"/g, (_, names) => PAINT[names] ? ` ${PAINT[names]}` : "")
    .replace(/ (?:aria-hidden|data-[\w-]+)="[^"]*"/g, "")
    .replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"')
    .concat("\n");
}

const islandWith = ({ look }, props) => alone(draw(createElement(FlatMap, { look: { ...look, logoUrl: null }, ...props })));

/** Cambia un pedazo del dibujo que tiene que estar. Si la app lo dibuja de otra manera, avisa en vez de dejarlo pasar. */
function swap(markup, from, to) {
  if (!markup.includes(from)) throw new Error(`La isla de la app ya no trae ${from}: hay que volver a mirar cómo queda en la portada.`);
  return markup.replaceAll(from, to);
}

/** El aire que rodea a la isla del espacio es azul, para verse de noche. De día parecería una mancha: ahí son nubes. */
const withClouds = (markup) => swap(swap(markup, 'fill="#4b76c4" opacity="0.28"', 'fill="#fff" opacity="0.55"'), 'fill="#8fb8f0" opacity="0.3"', 'fill="#fff" opacity="0.8"');
const byDay = ({ look }, markup) => (look.theme === "orbit" ? withClouds(markup) : markup);

const island = (facts) => byDay(facts, islandWith(facts, { places: facts.places, inside: facts.entered, waiting: facts.capacity - facts.entered, light: "day" }));
const nightIsland = (facts) => withWarmLight(islandWith(facts, { places: facts.places, inside: facts.entered, waiting: facts.capacity - facts.entered, light: "night" }));

/**
 * La misma isla antes de armarla, como en la pantalla de armar: sus lugares esperan en el agua, sin pintar, y la gente en el aro
 * también. En la bandera, donde va el dibujo del evento, queda el hueco.
 */
function islandToBuild(facts) {
  const { places, capacity, entered } = facts;
  const markup = islandWith(facts, { places: [], offered: places, waiting: capacity - entered, painted: false, open: false, light: "day" });
  const [emblem, stroke] = /<g transform="scale\(1\.25\) translate\(-12 -12\)" fill="none" stroke="(#[\da-f]+)"[^>]*><path [^>]*\/><\/g>/.exec(markup) ?? [];
  return byDay(facts, swap(markup, emblem, `<circle r="13.5" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-dasharray="5.6 4.4"/>`));
}

/** La foto de quienes fueron al taller, repartida en sus filas. Cada archivo mide lo mismo que la foto entera: se encima uno arriba del otro. */
function crowdRows(room) {
  const { cameIn, amount } = WORKSHOP;
  const photo = draw(createElement(PaidCrowd, { crowd: { places: cameIn, people: cameIn, paying: 0, each: 1 }, amount, isClosed: true, room }));
  const [, open, defs, seats] = /(<svg class="crowd-picture"[^>]*>)<defs>([\s\S]*?)<\/defs>([\s\S]*?)<\/svg>/.exec(photo);
  const cast = Object.fromEntries([...defs.matchAll(/<symbol id="([\w-]+)"[\s\S]*?<\/symbol>/g)].map(([symbol, id]) => [id, symbol]));
  // Cada lugar dice dónde va, y los de una fila están a la misma altura. La app dibuja de atrás para adelante; acá la 1 es la de adelante.
  const rows = {};
  const [, ...placed] = seats.split(/<g class="crowd-seat" style="transform:translate\(([-\d.]+)px, ([-\d.]+)px\)">/);
  for (let i = 0; i < placed.length; i += 3) (rows[`y${placed[i + 1]}`] ??= []).unshift(`<g transform="translate(${placed[i]} ${placed[i + 1]})">${placed[i + 2]}`);
  return Object.values(rows).reverse().map((row) => {
    const used = [...new Set([...row.join("").matchAll(/href="#([\w-]+)"/g)].map(([, id]) => id))];
    return alone(`${open}<defs>${used.map((id) => cast[id]).join("")}</defs>${row.join("")}</svg>`);
  });
}

/** Un QR en un solo trazo: cada tirada de cuadraditos oscuros es un rectángulo. */
function qrMarkup(address) {
  const code = qrcode(0, "M");
  code.addData(address);
  code.make();
  const size = code.getModuleCount();
  const rows = Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => (code.isDark(row, column) ? "1" : "0")).join(""));
  const path = rows.flatMap((row, y) => [...row.matchAll(/1+/g)].map(({ 0: run, index }) => `M${index} ${y}h${run.length}v1h-${run.length}z`)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path d="${path}"/></svg>\n`;
}

const person = (props) => draw(createElement(Person, { seed: TRAVELLER, ...props }));

/** Lo que va en site/, por nombre de archivo. En index.html solo cambia lo que está entre las marcas. */
export function sceneFiles(site = SITE) {
  const files = {
    "assets/viaje/lia.svg": alone(person({})),
    "assets/viaje/farol.svg": alone(draw(createElement(Lantern, { lit: 4 }))),
  };
  for (const [id, facts] of Object.entries(ISLANDS)) files[`assets/viaje/isla-${id}.svg`] = island(facts);
  for (const [id, facts] of Object.entries(LANDING_ISLANDS)) {
    files[`assets/viaje/isla-${id}-noche.svg`] = nightIsland(facts);
    files[`assets/viaje/isla-${id}-por-armar.svg`] = islandToBuild(facts);
  }
  for (const [lang, address] of Object.entries(SAMPLE)) files[`assets/viaje/qr-${lang}.svg`] = qrMarkup(address);
  crowdRows().forEach((row, i) => { files[`assets/viaje/gente-${i + 1}.svg`] = row; });
  crowdRows(WIDE_ROOM).forEach((row, i) => { files[`assets/viaje/gente-ancha-${i + 1}.svg`] = row; });

  // El cielo de la app deja lugar arriba y abajo para sus palabras: acá los faroles usan todo su cuadro.
  const spots = lanternSky(LANTERNS);
  const [top, bottom] = [Math.min(...spots.map(({ y }) => y)), Math.max(...spots.map(({ y }) => y))];
  const lanterns = spots.map(({ x, y, scale }) => `<i style="--x:${x.toFixed(1)};--y:${(((y - top) / (bottom - top)) * 100).toFixed(1)};--z:${scale.toFixed(2)}"></i>`);
  const groups = Array.from({ length: GROUPS }, (_, group) => `<div style="--tanda:${group}">${lanterns.filter((_, i) => i % GROUPS === group).join("")}</div>`);
  const page = readFileSync(join(site, "index.html"), "utf8");
  files["index.html"] = between(between(page, "lia", [person({ glow: 4, className: "lia" })]), "faroles", groups);
  return files;
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  for (const [name, text] of Object.entries(sceneFiles())) {
    mkdirSync(dirname(join(SITE, name)), { recursive: true });
    writeFileSync(join(SITE, name), text);
    console.log(`site/${name}`);
  }
}
