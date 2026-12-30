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

test("los dibujos de las escenas son los de la app de hoy: si no, node scripts/viaje-portada.mjs", async () => {
  const { sceneFiles } = await import("../scripts/viaje-portada.mjs");
  const files = sceneFiles();
  for (const [name, text] of Object.entries(files)) assert.ok(read(name) === text.replaceAll("\r\n", "\n"), `site/${name} quedó viejo`);
  assert.deepEqual(readdirSync(join(SITE, "assets", "viaje")).sort(), Object.keys(files).filter((name) => name !== "index.html").map((name) => name.split("/").at(-1)).sort());
});

test("en la foto del taller hay 35 personas en su moneda, y lo pagado y lo que volvió son las monedas de ese día", () => {
  const people = (name) => read(`assets/viaje/${name}`).split("<use ").length - 1;
  const names = readdirSync(join(SITE, "assets", "viaje"));
  const [phone, wide] = [/^gente-\d\.svg$/, /^gente-ancha-\d\.svg$/].map((which) => names.filter((name) => which.test(name)).map(people));
  // Las filas que cuenta viaje.js, de adelante para atrás, son las de los dibujos: las del celular y las de una pantalla ancha
  const [, inWide, inPhone] = /const FILAS = ancha\.matches \? (\[[\d, ]+\]) : (\[[\d, ]+\]);/.exec(read("viaje.js"));
  assert.deepEqual([phone, wide], [JSON.parse(inPhone), JSON.parse(inWide)]);
  for (const rows of [phone, wide]) assert.equal(rows.reduce((sum, row) => sum + row, 0), 35);
  // Debajo, un bloque por lo pagado y otro por lo que volvió, con el ancho y con las monedas de cada uno
  const [, bars] = /<dl>([\s\S]*?)<\/dl>/.exec(page);
  const amounts = [...bars.matchAll(/<dd>(\d+) <small>USDC<\/small><\/dd>/g)].map(([, amount]) => Number(amount));
  const coins = [...bars.matchAll(/class="monedas"[^>]*><path d="([^"]+)"/g)].map(([, path]) => path.split("a8 6 0 1 0 16 0").length - 1);
  assert.deepEqual(amounts, [35, 14]);
  assert.deepEqual(coins, amounts);
  assert.match(read("viaje.css"), /\.auspicio dl \{[^}]*grid-template-columns: 35fr 14fr/);
  assert.match(page, /<b aria-hidden="true">35<\/b>/);
});

test("lo que se dice del taller es toda la verdad, y no hay que ir a buscarla: fue antes de Rumbo, y el auspicio y la plata son de prueba", () => {
  const scene = /<section class="escena auspicio"[\s\S]*?<\/section>/.exec(page)[0];
  assert.match(scene, /de antes de Rumbo, repetido con auspicio y plata de prueba/);
  assert.match(scene, /from before Rumbo, replayed with a test sponsor and test money/);
  assert.match(page, /49 confirmed, 35 checked in\. In the replay/);
  assert.match(page, /Rumbo todavía no operó ningún evento en vivo[\s\S]*Rumbo has not run a live event yet/);
  // Y dónde se probó el escáner sin señal: lo mismo que docs/status.md
  assert.match(page, /Sin señal, el escáner se probó en Chrome y en <a [^>]*>un Android<\/a>\. Falta un iPhone\.[\s\S]*tested in Chrome and on <a [^>]*>an Android phone<\/a>\. An iPhone is still missing\./);
});

test("los cuatro mundos que se eligen son islas de la app, y cada uno abre la suya", async () => {
  const { TEMPLATE_WORLDS } = await import("../src/world/templates.ts");
  const { ISLANDS } = await import("../scripts/viaje-portada.mjs");
  const worlds = [...page.matchAll(/<li><a href="\/armar\?tipo=([\w-]+)"><img src="assets\/viaje\/isla-([\w-]+?)(?:-noche)?\.svg"/g)];
  assert.equal(worlds.length, 4);
  for (const [, goes, drawn] of worlds) {
    assert.equal(goes, drawn);
    assert.deepEqual([ISLANDS[goes].look, [...ISLANDS[goes].places]], [TEMPLATE_WORLDS[goes].look, [...TEMPLATE_WORLDS[goes].places]], goes);
  }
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
  const isHidden = (tag) => /class="[^"]*(?:hoja|oculto-visual|salto|a-mano)\b/.test(tag) || / (?:data-dato|hidden)[ >]/.test(tag) || tag.includes(` lang="${lang === "es" ? "en" : "es"}"`) || /^<(?:svg|script|style|title)\b/.test(tag);
  const words = [];
  const open = [];
  for (const [token, close, name, rest] of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([\w-]+)([^>]*)>|[^<]+/g)) {
    if (token.startsWith("<!--")) continue;
    if (!name) {
      if (!open.some(({ hides }) => hides)) words.push(...token.replaceAll("&nbsp;", " ").replaceAll("&amp;", "&").split(/\s+/).filter((word) => /\p{L}/u.test(word)));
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

test("la primera pantalla dice de qué se trata, qué hace Stellar y que todo es de prueba, y lo primero que ofrece es probarlo", () => {
  const first = page.slice(page.indexOf("<main>"), page.indexOf("</section>"));
  const [, line] = /<p class="portada-linea">([\s\S]*?)<\/p>/.exec(first);
  // Cada pedazo de la frase se enciende cuando la aguja señala dónde pasa: isla.js
  for (const step of ["gate", "food", "fountain"]) assert.equal(line.split(`data-paso="${step}"`).length - 1, 2, `${step}: una vez por idioma`);
  const textOf = (html) => [...html.matchAll(/(?:^|>)([^<>]*)/g)].map(([, text]) => text).join("");
  const says = (lang) => textOf(new RegExp(`<span lang="${lang}">([\\s\\S]*?)</span>\\s*(?:<span lang|$)`).exec(line)[1]);
  assert.match(says("es"), /escaneo.*almuerzo.*pago/);
  assert.match(says("en"), /scan.*lunch.*payment/);
  // El título dice lo que nadie más hace: quién paga, y por quién
  const [, title] = /<h1>([\s\S]*?)<\/h1>/.exec(first);
  assert.match(title.replaceAll("&nbsp;", " "), /El auspicio paga por quien vino\.[\s\S]*Sponsors pay for who came\./);
  // Stellar cuenta y también paga, y hoy es la red de prueba. El sello abre la hoja que lo explica
  assert.match(first, /class="sello-stellar" popovertarget="stellar"[\s\S]*?Contado y pagado en[\s\S]*?Counted &amp; paid on[\s\S]*?alt="Stellar"[\s\S]*?de prueba[\s\S]*?testnet/);
  // La gente de la isla es inventada, y se lee al lado de la cuenta
  assert.match(first, /class="isla-cuenta"[\s\S]*?adentro, de juego[\s\S]*?in, all pretend/);
  const [play, build] = [...first.matchAll(/<a class="boton [\s\S]*?<\/a>/g)].map(([link]) => link);
  assert.match(play, /boton-primario[\s\S]*Probalo <small>1 minuto<[\s\S]*Play it <small>1 minute</);
  assert.match(build, /href="\/armar" data-armar[\s\S]*Gratis[\s\S]*Free/);
  // Y al final se llama igual: es el mismo evento
  const last = page.slice(page.indexOf('<section class="escena final"'));
  assert.match(last, /href="\/e\/hackaton-de-la-comunidad\?lang=es"[^>]*><span lang="es">Probalo en 1 minuto<\/span><span lang="en">Play it in 1 minute</);
  // La pausa va en la cabecera: ahí ningún globo de la isla la tapa
  assert.match(page.slice(page.indexOf("<header"), page.indexOf("</header>")), /class="boton-icono isla-pausa"/);
});

test("de entrada se baja solo lo de la primera pantalla: los dibujos de cada escena se piden cuando está por verse", () => {
  const first = page.slice(page.indexOf("<main>"), page.indexOf("</section>"));
  const eager = [...first.matchAll(/<img [^>]*src="([^"]+)"[^>]*>/g)].filter(([image]) => !image.includes('loading="lazy"')).map(([, src]) => src);
  assert.deepEqual(eager, ["assets/stellar-logo-blanco.svg"], "el logo de día se pide si se elige un mundo de día");
  // Hasta que viaje.js les pone "cerca", las escenas no muestran sus dibujos, y lo que no se muestra no se pide. Sin JavaScript se ven todos
  assert.match(read("viaje.css"), /^\.js \.escena:not\(\.cerca\) img \{ display: none; \}$/m);
  assert.match(read("viaje.css"), /^\.js \.escena:not\(\.cerca\) \.faroles i \{ background-image: none; \}$/m);
  // Y se los pone de a una: cuando se la está viendo, cuando asoma la anterior y, a las dos que siguen, cuando ya cayó la isla
  const script = read("viaje.js");
  assert.equal(script.split('classList.add("cerca")').length - 1, 1);
  assert.match(script, /async function conSusDibujos\(escena\) \{\s*escena\.classList\.add\("cerca"\)/);
  assert.match(script, /ratoLibre\(300\).then\(\(\) => conSusDibujos\(target\)\);/);
  assert.match(script, /yaCayo\.then\(async \(\) => \{\s*for \(const escena of escenas\.slice\(0, 2\)\) \{\s*await ratoLibre\(\);\s*conSusDibujos\(escena\);/);
  assert.match(script, /empiezaABajar\.then\(\(\) => \{\s*for \(const escena of escenas\) if \(!escena\.matches\("\.cerca"\)\) seAcerca\.observe\(escena\);/);
  // Y las otras dos islas, cuando alguien se acerca a la que se ve
  assert.doesNotMatch(read("isla.js"), /setTimeout\(bajarLasOtras/);
});

test("los enlaces de la prueba, de la muestra y del taller son los que tienen que ser, en cada idioma", () => {
  for (const [es, en] of [
    ["/e/hackaton-de-la-comunidad?lang=es", "/e/community-hackathon?lang=en"],
    ["/e/workshop-replay?lang=es", "/e/workshop-replay?lang=en"],
    ["/informe/pYadz0kjGebYgRSBYLTSpw?lang=es", "/informe/pYadz0kjGebYgRSBYLTSpw?lang=en"],
    ["/pozo/CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3/1?lang=es", "/pozo/CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3/1?lang=en"],
    ["/votacion/c088025f-8254-4ae7-aecc-bee9894bb128?lang=es", "/votacion/c088025f-8254-4ae7-aecc-bee9894bb128?lang=en"],
    ["/vivo/whole-day?dia=1&amp;lang=es", "/vivo/whole-day?dia=1&amp;lang=en"],
  ]) assert.ok(page.includes(`href="${es}" data-href-en="${en}"`), es);
  for (const tx of ["cb07497e8dea01d64e5a3a527dd239649af7926e6fd24c0679d1c9598887cd14", "7226141f4d35bbe56b4d7dbf1ae8389c1e536f0eaed0233a8724f7290ec464f2"]) assert.ok(page.includes(`https://stellar.expert/explorer/testnet/tx/${tx}`), tx);
  assert.doesNotMatch(page, /\/e\/hackaton-comunidad\b/, "ese evento es el viejo");
  // Cada botón abre una hoja que existe, ninguna queda sin el suyo, y todas se cierran también con un botón
  const [cards, sheets, closers] = [/popovertarget="(\w+)">/g, /<section class="hoja" id="(\w+)"/g, /popovertarget="(\w+)" popovertargetaction="hide"/g].map((pattern) => [...page.matchAll(pattern)].map(([, id]) => id).sort());
  assert.equal(cards.length, 9, "las siete del final, la del taller y, otra vez, la de Stellar en la primera pantalla");
  assert.deepEqual([...new Set(cards)], sheets);
  assert.deepEqual(closers, sheets);
});

test("cada hoja se lee de un vistazo: al abrirla hay menos de cien palabras, y el resto espera en desplegables cerrados", () => {
  for (const [, id, sheet] of page.matchAll(/<section class="hoja" id="(\w+)"[^>]*>([\s\S]*?)<\/section>/g)) {
    const asOpened = sheet.replace(/<figure[\s\S]*?<\/figure>/g, "").replace(/(<summary>[\s\S]*?<\/summary>)[\s\S]*?<\/details>/g, "$1</details>");
    for (const lang of ["es", "en"]) assert.ok(visibleWords(asOpened, lang).length <= 110, `${id}, ${lang}: ${visibleWords(asOpened, lang).length}`);
    assert.doesNotMatch(sheet, /<details [^>]*open/, id);
  }
});

test("los dibujos de las escenas pesan poco, no traen nada de afuera y se bajan recién cuando se acercan", () => {
  const drawings = readdirSync(join(SITE, "assets", "viaje"));
  const weigh = (names) => names.reduce((sum, name) => sum + gzipSync(read(`assets/viaje/${name}`)).length, 0);
  // Lo que baja quien no elige otra isla: lo que nombra la página. La foto de la gente es una u otra, según la pantalla
  const named = [...new Set([...page.matchAll(/assets\/viaje\/([\w-]+\.svg)/g)].map(([, name]) => name).concat("farol.svg"))];
  for (const other of [/^gente-ancha/, /^gente-\d/]) assert.ok(weigh(named.filter((name) => !other.test(name))) < 80_000, `${weigh(named)}`);
  for (const name of drawings) assert.doesNotMatch(read(`assets/viaje/${name}`), /(?:href|src)="(?!#)|url\(|var\(|<script/, name);
  for (const [image] of page.matchAll(/<img [^>]*src="assets\/viaje\/[^>]*>/g)) assert.match(image, /width="\d+" height="\d+" loading="lazy"/, image);
});
