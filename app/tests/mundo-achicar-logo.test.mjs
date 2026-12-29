// El logo propio se achica en el navegador hasta que entra: lo que se manda pesa menos que el tope del servidor, el servidor
// lo acepta por lo que es, y es de un tipo que la imagen de compartir sabe dibujar. Y la isla se tiñe de su color.
import assert from "node:assert/strict";
import { test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";

const { ATTEMPTS, firstThatFits, fitted, isOpaque, readLogo } = await import("../src/components/world/build/logo-file.ts");
const { accentOf } = await import("../src/components/world/build/logo-color.ts");
const { LOGO_MAX_BYTES } = await import("../src/world/saving.ts");

/** Un navegador de mentira: cada intento pesa lo que diga `weigh`. */
function codificador(weigh) {
  const pedidos = [];
  const encode = async (attempt) => {
    pedidos.push(attempt);
    const size = weigh(attempt);
    return size === null ? null : { size, attempt };
  };
  return { encode, pedidos };
}

test("un logo de los de siempre sale en PNG, entero, al primer intento", async () => {
  const liviano = codificador(() => 8_000);
  assert.deepEqual((await firstThatFits(liviano.encode)).attempt, { side: 256, type: "image/png" });
  assert.equal(liviano.pedidos.length, 1);
});

test("una foto no entra en PNG: va en JPG, del mismo tamaño, antes de achicarla", async () => {
  const foto = codificador(({ side, type, quality }) => (type === "image/png" ? side * 900 : side * 180 * quality));
  const elegida = await firstThatFits(foto.encode);
  assert.ok(elegida.size <= LOGO_MAX_BYTES);
  assert.deepEqual([elegida.attempt.side, elegida.attempt.type], [256, "image/jpeg"], "antes baja la calidad que el tamaño");
});

test("uno con transparencia nunca va en JPG, que le pondría un cuadrado atrás: se achica hasta que entra", async () => {
  const { encode } = codificador(({ side, type }) => (type === "image/jpeg" ? null : side * 300));
  assert.deepEqual((await firstThatFits(encode)).attempt, { side: 104, type: "image/png" });
  const borde = new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 254]);
  assert.equal(isOpaque(borde), false);
  assert.equal(isOpaque(borde.subarray(0, 4)), true);
});

test("si nada entra, no hay logo: nunca se manda uno pasado del tope", async () => {
  assert.equal(await firstThatFits(codificador(() => LOGO_MAX_BYTES + 1).encode), null);
  assert.equal((await firstThatFits(codificador(() => LOGO_MAX_BYTES).encode)).size, LOGO_MAX_BYTES, "justo en el tope entra");
  const peorPng = ({ side }) => side * side * 4;
  assert.ok(ATTEMPTS.some((attempt) => peorPng(attempt) <= LOGO_MAX_BYTES), "el más chico entra siempre, tenga lo que tenga");
});

test("se achica sin deformar, no se agranda, y un dibujo que no dice cuánto mide igual sale", () => {
  assert.deepEqual(fitted(1200, 300, 256), { width: 256, height: 64 });
  assert.deepEqual(fitted(300, 1200, 256), { width: 64, height: 256 });
  assert.deepEqual(fitted(80, 40, 256), { width: 80, height: 40 });
  assert.deepEqual(fitted(4000, 3, 256), { width: 256, height: 1 });
  assert.deepEqual(fitted(0, 0, 256), { width: 256, height: 256 });
});

// ---------- La foto de la cámara ----------

/**
 * Un navegador de mentira que anota lo que cuesta: abrir la imagen entera en la página (`entera`), pedirla ya chica (`chica`) y cada
 * dibujo. `foto`: cuánto mide, ya derecha. `pesa`: lo que ocupa cada intento.
 */
function navegador(t, { foto: [width, height] = [3000, 4000], opaca = true, achica = true, pesa = () => 9_000 } = {}) {
  const hizo = { entera: 0, chica: [], dibujos: [], lecturas: 0, archivos: [], soltadas: 0 };
  class Image {
    naturalWidth = width;
    naturalHeight = height;
    set src(_) { queueMicrotask(() => (width ? this.onload() : this.onerror())); }
    async decode() { hizo.entera++; }
  }
  class FileReader {
    readAsDataURL({ type }) { this.result = `data:${type};base64,AA`; queueMicrotask(() => this.onload()); }
  }
  const canvas = () => ({
    getContext() {
      return {
        drawImage: (_, _x, _y, w, h) => hizo.dibujos.push(`${w}x${h}`),
        getImageData: (_x, _y, w, h) => (hizo.lecturas++, { data: new Uint8ClampedArray(w * h * 4).fill(opaca ? 255 : 0) }),
      };
    },
    toBlob(done, type, quality) {
      hizo.archivos.push(`${Math.max(this.width, this.height)} ${type.split("/")[1]}${quality ? ` ${quality}` : ""}`);
      queueMicrotask(() => done({ type, size: pesa(this, type) }));
    },
  });
  const createImageBitmap = async (_, { resizeWidth }) => {
    hizo.chica.push(resizeWidth);
    const [w, h] = achica ? [resizeWidth, Math.round((resizeWidth * height) / width)] : [width, height];
    return { width: w, height: h, close: () => hizo.soltadas++ };
  };
  Object.assign(globalThis, { Image, FileReader, createImageBitmap, document: { createElement: canvas } });
  t.mock.method(URL, "createObjectURL", () => "blob:foto");
  t.mock.method(URL, "revokeObjectURL", () => {});
  t.after(() => ["Image", "FileReader", "createImageBitmap", "document"].forEach((name) => delete globalThis[name]));
  return hizo;
}
const archivo = { size: 6_000_000 };

test("una foto de doce millones de puntos se pide ya chica: la página nunca la abre entera", async (t) => {
  const hizo = navegador(t);
  const { logoUrl } = await readLogo(archivo);
  assert.equal(logoUrl, "data:image/png;base64,AA");
  assert.deepEqual([hizo.entera, hizo.chica, hizo.soltadas], [0, [192], 1], "de 3000 por 4000 a 192 por 256, y la grande se suelta");
  assert.deepEqual(hizo.archivos, ["256 png"], "corta en el primero que entra");
});

test("se dibuja una vez por tamaño y se mira una sola vez si tiene transparencia; con ella, siempre PNG", async (t) => {
  const pesada = navegador(t, { pesa: ({ width, height }) => Math.max(width, height) * 300 });
  await readLogo(archivo);
  assert.deepEqual(pesada.archivos, ["256 png", "256 jpeg 0.9", "256 jpeg 0.75", "192 png", "192 jpeg 0.9", "192 jpeg 0.75", "144 png", "144 jpeg 0.9", "144 jpeg 0.75", "104 png"]);
  assert.deepEqual(pesada.dibujos, ["192x256", "144x192", "108x144", "78x104", "36x48"], "uno por tamaño, y el del color");
  assert.equal(pesada.lecturas, 2, "la transparencia y el color");
  const transparente = navegador(t, { opaca: false, pesa: ({ width, height }) => Math.max(width, height) * 300 });
  await readLogo(archivo);
  assert.deepEqual(transparente.archivos, ["256 png", "192 png", "144 png", "104 png"]);
});

test("una imagen enorme se rechaza antes de abrirla, y lo que no es una imagen también", async (t) => {
  const enorme = navegador(t, { foto: [9000, 6000] });
  assert.equal(await readLogo(archivo), "tooBig");
  assert.equal(await readLogo({ size: 16 * 1024 * 1024 }), "tooBig");
  assert.deepEqual([enorme.entera, enorme.chica.length, enorme.dibujos.length], [0, 0, 0]);
  navegador(t, { foto: [6000, 4000] });
  assert.equal(typeof (await readLogo(archivo)), "object", "la de una cámara de veinticuatro millones entra");
  navegador(t, { foto: [0, 0] });
  assert.equal(await readLogo(archivo), "notAnImage");
});

test("un logo dibujado (SVG) entra aunque diga que mide como una lona: no tiene puntos que ocupen memoria", async (t) => {
  const dibujo = navegador(t, { foto: [11339, 7559], achica: false });
  assert.equal(typeof (await readLogo({ size: 184, type: "image/svg+xml" })), "object");
  assert.equal(dibujo.dibujos[0], "256x171");
  assert.equal(await readLogo({ size: 184, type: "image/png" }), "tooBig", "una foto de esa medida, no");
});

test("si el navegador no la achica o no la endereza, se la abre como antes, una sola vez", async (t) => {
  const viejo = navegador(t, { achica: false, pesa: ({ width, height }) => Math.max(width, height) * 300 });
  assert.equal(typeof (await readLogo(archivo)), "object");
  assert.deepEqual([viejo.entera, viejo.soltadas, viejo.dibujos[0]], [1, 1, "192x256"]);
  const masViejo = navegador(t);
  delete globalThis.createImageBitmap;
  assert.equal(typeof (await readLogo(archivo)), "object");
  assert.equal(masViejo.entera, 1);
});

test("elegir otra foto deja la anterior: ni sigue trabajando ni llega después a pisar a la nueva", async (t) => {
  const hizo = navegador(t);
  const otra = new AbortController();
  const primera = readLogo(archivo, otra.signal);
  otra.abort();
  await primera;
  assert.deepEqual(hizo.archivos, []);

  // En la pantalla: la primera tarda más que la segunda, y queda la segunda
  const esperan = [];
  const { render } = componente("components/world/build/cards/LogoUpload.tsx", {
    "@/i18n/client.tsx": { useT: () => (key) => key },
    "../logo-file.ts": { readLogo: (file, signal) => new Promise((done) => esperan.push({ file, signal, done })) },
  });
  const puestos = [];
  const dibujada = () => nodes(render("LogoUpload", { isChange: false, onLogo: ({ logoUrl }) => puestos.push(logoUrl) }));
  const elegir = (file) => dibujada().find((node) => node.type === "input").props.onChange({ target: { files: [file], value: "x" } });
  const [una, dos] = [elegir("una"), elegir("dos")];
  assert.deepEqual(esperan.map(({ signal }) => signal.aborted), [true, false]);
  esperan[1].done({ logoUrl: "dos", accent: null });
  esperan[0].done({ logoUrl: "una", accent: null });
  await Promise.all([una, dos]);
  assert.deepEqual(puestos, ["dos"]);
  // Y si no sirve, se dice por qué
  const problema = () => dibujada().find((node) => node.props?.role === "status").props.children;
  assert.equal(problema(), false);
  const tres = elegir("tres");
  esperan[2].done("tooBig");
  await tres;
  assert.equal(problema(), "mundo.armar.look.muyGrande");
});

// ---------- El color ----------

/** Una imagen con tantos puntos de cada color. Cada uno va como "rrggbb", con su opacidad si no es entera. */
const imagen = (colores) => new Uint8ClampedArray(colores.flatMap(([hex, cuantos, opacidad = 255]) => Array(cuantos).fill([...Buffer.from(hex, "hex"), opacidad]).flat()));

test("la isla toma el color del logo: el que más hay, sin contar el fondo", () => {
  const casos = { "e2001a": "orange", "ffcc00": "yellow", "0aa14b": "green", "0057b8": "blue", "6d28d9": "violet", "ec008c": "pink" };
  for (const [hex, accent] of Object.entries(casos)) assert.equal(accentOf(imagen([["ffffff", 90], ["111111", 20], [hex, 12]])), accent, hex);
  assert.equal(accentOf(imagen([["0057b8", 10], ["ffcc00", 40]])), "yellow");
  assert.equal(accentOf(imagen([["0057b8", 10], ["ffcc00", 40, 0]])), "blue", "lo transparente no se ve");
});

test("un logo blanco, negro o gris no tiñe nada, y una mancha de color tampoco", () => {
  assert.equal(accentOf(imagen([["ffffff", 50], ["000000", 50], ["7a7d80", 50]])), null);
  assert.equal(accentOf(imagen([["ffffff", 990], ["e2001a", 3]])), null);
  assert.equal(accentOf(new Uint8ClampedArray()), null);
});
