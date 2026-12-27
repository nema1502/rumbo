// La portada es un viaje de siete escenas con pocas palabras. Acá se cuida que siga así, que diga lo mismo en los dos idiomas, que
// los números sean los del taller de verdad, y que los dibujos sean los de la app: si allá cambian, esta prueba lo dice.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { APP_DIR, entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const SITE = join(APP_DIR, "..", "site");
const read = (name) => readFileSync(join(SITE, name), "utf8").replaceAll("\r\n", "\n");
const page = read("index.html");

/** Las piezas de la app de donde salen los dibujos. */
const PIECES = ["components/aura/Person.tsx", "components/sponsor/PaidCrowd.tsx", "components/voto/Lantern.tsx", "components/voto/lantern-sky.ts"];
const hasPieces = PIECES.every((piece) => existsSync(join(APP_DIR, "src", piece)));

test("los dibujos de las escenas son los de la app de hoy: si no, node scripts/viaje-portada.mjs", { skip: !hasPieces }, async () => {
  const { sceneFiles } = await import("../scripts/viaje-portada.mjs");
  const files = sceneFiles();
  for (const [name, text] of Object.entries(files)) assert.ok(read(name) === text.replaceAll("\r\n", "\n"), `site/${name} quedó viejo`);
  assert.deepEqual(readdirSync(join(SITE, "assets", "viaje")).sort(), Object.keys(files).filter((name) => name !== "index.html").map((name) => name.split("/").at(-1)).sort());
});

test("en la foto del taller hay 35 personas en su moneda y 14 lugares vacíos, que es lo que dice la página", () => {
  const rows = readdirSync(join(SITE, "assets", "viaje")).filter((name) => name.startsWith("gente-")).map((name) => read(`assets/viaje/${name}`));
  const count = (what) => rows.reduce((sum, row) => sum + row.split(what).length - 1, 0);
  assert.equal(count("<use "), 35);
  assert.equal(count('stroke-dasharray="4 3.4"'), 14);
  // Las filas que cuenta viaje.js, de adelante para atrás, son las de los dibujos
  const [, counted] = /const FILAS = \[([\d, ]+)\];/.exec(read("viaje.js"));
  assert.deepEqual(counted.split(", ").map(Number), rows.map((row) => row.split("<use ").length - 1).filter(Boolean));
  assert.match(page, /<b aria-hidden="true">35<\/b>[\s\S]*<dd>35<\/dd>[\s\S]*<dd>14<\/dd>/);
  assert.match(page, /49 signed up, 35 came/);
});

test("son siete escenas, y cada una tiene su título y el color de su cielo", () => {
  const scenes = [...page.matchAll(/<section class="(?:portada|escena)[^>]*>/g)].map(([tag]) => tag);
  assert.equal(scenes.length, 7);
  for (const scene of scenes.slice(1)) {
    assert.match(scene, /data-cielo="#[\da-f]{6}"/, scene); // el de la barra del celular: viaje.js
    const [, title] = /aria-labelledby="([\w-]+)"/.exec(scene);
    assert.ok(page.includes(`<h2 id="${title}">`), title);
  }
});

test("cada texto está en los dos idiomas, uno al lado del otro", () => {
  const body = page.slice(page.indexOf("<body>"));
  const langs = [...body.matchAll(/<(\w+)[^>]*? lang="(es|en)"/g)].map(([, tag, lang]) => ({ tag, lang }));
  assert.ok(langs.length > 200);
  for (let i = 0; i < langs.length; i += 2) {
    const [first, second] = [langs[i], langs[i + 1]];
    assert.deepEqual([first.lang, second?.lang, second?.tag], ["es", "en", first.tag], `el texto número ${i / 2 + 1} no tiene su par`);
  }
  // Lo que oye un lector de pantalla y adónde lleva cada enlace: el castellano en su lugar y el inglés al lado
  for (const [tag] of body.matchAll(/<\w+ [^>]*data-aria-en="[^"]*"[^>]*>/g)) assert.match(tag, /aria-label="[^"]+"/, tag);
  for (const [, tag, label] of body.matchAll(/<(\w+) (?=[^>]*aria-label="([^"]+)")(?![^>]*data-aria-en)[^>]*>/g)) assert.equal(tag, "div", `sin traducir: ${label}`); // la isla: isla.js
});

/** Lo que se ve de la página en un idioma, sin lo que está guardado en las hojas ni los datos: nombres, fechas y números. */
function visibleWords(html, lang) {
  const isHidden = (tag) => /class="[^"]*(?:hoja|oculto-visual|salto|a-mano)\b/.test(tag) || / data-dato[ >]/.test(tag) || tag.includes(` lang="${lang === "es" ? "en" : "es"}"`) || /^<(?:svg|script|style|title)\b/.test(tag);
  const words = [];
  const open = [];
  for (const [token, close, name, rest] of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(\/?)([\w-]+)([^>]*)>|[^<]+/g)) {
    if (!name) {
      if (!open.some(({ hides }) => hides)) words.push(...token.replaceAll("&nbsp;", " ").split(/\s+/).filter((word) => /\p{L}/u.test(word)));
    } else if (close) open.splice(open.findLastIndex((tag) => tag.name === name));
    else if (!rest.endsWith("/") && !/^(?:img|br|meta|link)$/.test(name)) open.push({ name, hides: isHidden(token) });
  }
  return words;
}

test("se lee de un vistazo: hasta 35 palabras en la primera pantalla y hasta 250 en toda la página", () => {
  const body = page.slice(page.indexOf("<body>"), page.indexOf("</main>"));
  const first = body.slice(0, body.indexOf("</section>"));
  for (const lang of ["es", "en"]) {
    assert.ok(visibleWords(first, lang).length <= 35, `${lang}, la primera: ${visibleWords(first, lang).length}`);
    assert.ok(visibleWords(body, lang).length <= 250, `${lang}, toda: ${visibleWords(body, lang).length}`);
  }
  assert.ok(visibleWords(first, "en").includes("game."), "la cuenta no está leyendo la página");
});

test("los enlaces de la prueba, de la muestra y del taller son los que tienen que ser, en cada idioma", () => {
  for (const [es, en] of [
    ["/e/hackaton-de-la-comunidad?lang=es", "/e/community-hackathon?lang=en"],
    ["/e/workshop-replay?lang=es", "/e/workshop-replay?lang=en"],
    ["/informe/pYadz0kjGebYgRSBYLTSpw?lang=es", "/informe/pYadz0kjGebYgRSBYLTSpw?lang=en"],
  ]) assert.ok(page.includes(`href="${es}" data-href-en="${en}"`), es);
  for (const tx of ["cb07497e8dea01d64e5a3a527dd239649af7926e6fd24c0679d1c9598887cd14", "7226141f4d35bbe56b4d7dbf1ae8389c1e536f0eaed0233a8724f7290ec464f2"]) assert.ok(page.includes(`https://stellar.expert/explorer/testnet/tx/${tx}`), tx);
  assert.doesNotMatch(page, /\/e\/hackaton-comunidad\b/, "ese evento es el viejo");
  // Cada ficha abre una hoja que existe, ninguna hoja queda sin su ficha, y todas se cierran también con un botón
  const [cards, sheets, closers] = [/popovertarget="(\w+)">/g, /<section class="hoja" id="(\w+)"/g, /popovertarget="(\w+)" popovertargetaction="hide"/g].map((pattern) => [...page.matchAll(pattern)].map(([, id]) => id).sort());
  assert.equal(cards.length, 7);
  assert.deepEqual(cards, sheets);
  assert.deepEqual(closers, sheets);
});

test("los dibujos de las escenas pesan poco, no traen nada de afuera y se bajan recién cuando se acercan", () => {
  const drawings = readdirSync(join(SITE, "assets", "viaje"));
  const weight = drawings.reduce((sum, name) => sum + gzipSync(read(`assets/viaje/${name}`)).length, 0);
  assert.ok(weight < 80_000, `${weight}`);
  for (const name of drawings) assert.doesNotMatch(read(`assets/viaje/${name}`), /(?:href|src)="(?!#)|url\(|var\(|<script/, name);
  for (const [image] of page.matchAll(/<img [^>]*src="assets\/viaje\/[^>]*>/g)) assert.match(image, /width="\d+" height="\d+" loading="lazy"/, image);
});
