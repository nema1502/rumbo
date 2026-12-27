// El logo: que sea el que se eligió, que en todos lados salga del mismo dibujo (docs/marca.md), y que cuando se mueve sea porque
// alguien está esperando, y se lo diga también a quien no lo ve. Sus colores se prueban en marca.test.mjs.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { SITE_ENTRIES } from "../scripts/copiar-sitio.mjs";
import { IMAGES, TEXTS, loadSharp, staleImage, staleText } from "../scripts/iconos.mjs";
import { ARO, FIRME, REST, draw, poseFor, tilted } from "../src/components/marca/aro.ts";
import { CRUISE, advance, arriving, hasLanded, landingFor, resting } from "../src/components/marca/spin.ts";
import { LOCKUP, lockupSvg } from "../src/components/marca/wordmark.ts";

test("el logo es, trazo por trazo, el que se eligió", () => {
  assert.deepEqual(draw(ARO), {
    ink: "M48.19 21.91A29 19.14 35 1 1 37.17 14.19L30.96 19.7A20.4 11.64 35 1 0 45.13 29.63ZM25.24 27.59L39.68 37.7L39.37 38.46L32.37 44.41A18.3 9.54 35 0 1 21.44 36.75L24.63 28.14ZM17.04 48.59A31.1 21.24 35 0 0 22.74 52.58L12.27 61.48Z",
    tip: "M24.63 28.14L53.68 2.34L39.37 38.46Z",
    single: "M48.19 21.91A29 19.14 35 1 1 37.17 14.19L30.96 19.7A20.4 11.64 35 1 0 45.13 29.63ZM24.63 28.14L53.68 2.34L39.37 38.46L32.37 44.41A18.3 9.54 35 0 1 21.44 36.75ZM17.04 48.59A31.1 21.24 35 0 0 22.74 52.58L12.27 61.48Z",
  });
  assert.deepEqual(draw(FIRME), {
    ink: "M51.28 14.69A27.5 27.5 0 1 1 43.83 9.48L37.71 15.34A19.8 19.8 0 1 0 47.86 22.45ZM26.2 29.26L38.72 38.03L38.39 38.77L22.59 47.73L25.61 29.83Z",
    tip: "M25.61 29.83L54.48 2.19L38.39 38.77Z",
    single: "M51.28 14.69A27.5 27.5 0 1 1 43.83 9.48L37.71 15.34A19.8 19.8 0 1 0 47.86 22.45ZM25.61 29.83L54.48 2.19L38.39 38.77L22.59 47.73Z",
  });
  assert.deepEqual([poseFor(16), poseFor(24), poseFor(25), poseFor(512)], [FIRME, FIRME, ARO, ARO]);
});

test("el que baila, quieto, es el logo; y en ninguna vuelta se rompe ni se va de su lugar", () => {
  const numeros = (trazo) => trazo.match(/-?[\d.]+/g).map(Number);
  const [logo, reposo] = [draw(ARO), draw(tilted(REST.tilt, REST.turn))];
  for (const pieza of ["ink", "tip"]) {
    const [a, b] = [numeros(logo[pieza]), numeros(reposo[pieza])];
    assert.equal(a.length, b.length, pieza);
    a.forEach((valor, i) => assert.ok(Math.abs(valor - b[i]) < 0.1, `${pieza}: ${valor} contra ${b[i]}`));
  }
  for (let inclinada = 18; inclinada <= 34; inclinada += 2) {
    for (let vuelta = 0; vuelta < 360; vuelta += 5) {
      const { ink, tip } = draw(tilted(inclinada, vuelta), 4);
      assert.match(ink + tip, /^(?:[MLA][-\d. ]+|Z)+$/, `${inclinada} y ${vuelta}`);
      // De un arco importa dónde termina: lo de antes son sus radios y su giro.
      const puntos = numeros((ink + tip).replace(/A\S+ \S+ \S+ \d \d /g, "L"));
      assert.ok(Math.min(...puntos) > -18 && Math.max(...puntos) < 81, `${inclinada} y ${vuelta}: se sale más de un cuarto`);
    }
  }
});

test("al plantarse frena de entrada: no pega un latigazo, se pasa apenas y no se hace esperar", () => {
  const plantar = (giro, cuadro) => {
    const destino = landingFor(giro);
    let [segundos, pasada] = [0, 0];
    while (!hasLanded(giro, destino)) {
      advance(giro, cuadro, destino);
      segundos += cuadro;
      pasada = Math.max(pasada, giro.turn - destino);
      assert.ok(giro.speed <= CRUISE, `a ${Math.round(giro.speed)} grados por segundo, y bailando iba a ${CRUISE}`);
      assert.ok(segundos < 2, "tarda más de dos segundos en quedarse quieta");
    }
    assert.ok(pasada < 6, `se pasa ${pasada} grados`);
  };
  // En una pantalla de 60 cuadros por segundo, y en una de 120.
  for (const cuadro of [0.016, 0.008]) {
    plantar(arriving(), cuadro);
    // Lo que se esperaba puede quedar en cualquier punto de la vuelta, también apenas empezó a girar.
    for (let bailado = 0.05; bailado < 3; bailado += 0.05) {
      const giro = resting();
      for (let i = 0; i < bailado / cuadro; i++) advance(giro, cuadro, null);
      plantar(giro, cuadro);
    }
  }
});

test("el logo con el nombre entra entero en su cuadro", async () => {
  // Se dibuja con aire alrededor: si algo cae ahí, en la imagen que sale al compartir un evento se vería cortado.
  const [aire, escala] = [6, 4];
  const [ancho, alto] = [LOCKUP.width + 2 * aire, LOCKUP.height + 2 * aire];
  for (const single of [false, true]) {
    const dibujo = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho * escala}" height="${alto * escala}" viewBox="${-aire} ${-aire} ${ancho} ${alto}">${lockupSvg("#000000", { single })}</svg>`;
    const { data, info } = await loadSharp()(Buffer.from(dibujo)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const afuera = (x, y) => x < aire * escala - 1 || y < aire * escala - 1 || x > (aire + LOCKUP.width) * escala + 1 || y > (aire + LOCKUP.height) * escala + 1;
    let pintados = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] === 0) continue;
      const pixel = (i - 3) / 4;
      const [x, y] = [pixel % info.width, Math.floor(pixel / info.width)];
      assert.ok(!afuera(x, y), `se sale en ${x / escala - aire}, ${y / escala - aire}`);
      pintados++;
    }
    assert.ok(pintados > 10_000, "no se dibujó nada");
  }
});

test("cada archivo con la marca sale del mismo dibujo", async () => {
  const alDia = "quedó viejo: corré node scripts/iconos.mjs";
  for (const ruta of Object.keys(TEXTS)) assert.equal(staleText(ruta), null, `${ruta} ${alDia}`);
  // Las imágenes se vuelven a dibujar y se comparan píxel por píxel: si una se guardó cortada, o con otro naranja, salta acá.
  for (const ruta of Object.keys(IMAGES)) assert.equal(await staleImage(ruta), null, `${ruta} ${alDia}`);
});

test("la brújula de antes no quedó en ningún lado", () => {
  const vieja = /M32 4 ?L41 32|M32 11 ?L38\.5 32|rumboBrujula|logo-tinta/;
  const raiz = fileURLToPath(new URL("../../", import.meta.url));
  // En app/public/ está también la copia de la landing que deja pnpm dev: puede ser de otra rama, y no se versiona.
  const copia = (ruta) => ruta.startsWith(join("app", "public") + sep) && SITE_ENTRIES.includes(ruta.split(sep)[2]);
  const quedan = [];
  for (const carpeta of ["site", "docs", "app/src", "app/public", "app/scripts", "app/informes"]) {
    for (const archivo of readdirSync(join(raiz, carpeta), { recursive: true, withFileTypes: true })) {
      const ruta = relative(raiz, join(archivo.parentPath, archivo.name));
      if (!archivo.isFile() || copia(ruta) || !/\.(?:html|svg|css|js|mjs|ts|tsx|tex|cls|md|webmanifest)$/.test(ruta)) continue;
      if (vieja.test(readFileSync(join(raiz, ruta), "utf8"))) quedan.push(ruta);
    }
  }
  assert.deepEqual(quedan, [], "la trajo otra rama: en la landing la cambia node scripts/iconos.mjs; en el código, usá components/marca");
});

test("la espera dice siempre qué se está esperando, y quien pidió menos movimiento no la ve moverse", () => {
  const componentes = fileURLToPath(new URL("../src/components/", import.meta.url));
  const pieza = (ruta) => readFileSync(join(componentes, ruta), "utf8").replaceAll("\r\n", "\n");
  assert.match(pieza("marca/Waiting.tsx"), /\n  why: string;\n/, "el motivo no es opcional");
  assert.match(pieza("marca/DancingMark.tsx"), /matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\) return paint\(LOGO\);/);

  const espera = /<(?:Waiting[\s>]|DancingMark dancing=\{(?!false))/;
  const pantallas = readdirSync(componentes, { recursive: true }).filter((ruta) => ruta.endsWith(".tsx") && espera.test(pieza(ruta)));
  assert.ok(pantallas.length > 0);
  for (const ruta of pantallas) {
    const fuente = pieza(ruta);
    for (const { index } of fuente.matchAll(new RegExp(espera, "g"))) {
      const linea = `${ruta}:${fuente.slice(0, index).split("\n").length}`;
      assert.match(fuente.slice(0, index), /(?:aria-live="polite"|role="status")(?:(?!<\/div>)[\s\S])*$/, `${linea}: la espera va adentro de una zona que se anuncie sola`);
    }
    // La zona está en la página desde antes de que haya algo que decir: si aparece junto con la espera, el lector de pantalla no la lee.
    assert.doesNotMatch(fuente, new RegExp(`(?:&&|\\?)\\s*\\(?\\s*<div[^<>]*(?:aria-live="polite"|role="status")[^<>]*>(?:[^}<]|<>)*${espera.source}`), `${ruta}: la zona aparece recién con la espera`);
    // aria-busy alrededor le pide al lector que se calle justo mientras se espera. En el botón que se tocó, sí.
    assert.doesNotMatch(fuente, /<(?!Boton\b)[A-Za-z][^<>]*\saria-busy/, `${ruta}: aria-busy va solo en el botón`);
  }
});
