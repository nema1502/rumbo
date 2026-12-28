// Rumbo se instala en el celular desde cualquier página, menos donde se instala otra cosa: el escáner y la credencial.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { loadSharp } from "../scripts/iconos.mjs";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const manifest = (lang) => JSON.parse(read(`public/instalar/rumbo.${lang}.webmanifest`));

test("lo que se instala es lo mismo en los dos idiomas, y todo lo que nombra existe", () => {
  const [es, en] = [manifest("es"), manifest("en")];
  const shape = ({ id, start_url, scope, display, icons, shortcuts }) => ({ id, start_url, scope, display, icons, urls: shortcuts.map((s) => s.url) });
  assert.deepEqual(shape(es), shape(en));
  assert.deepEqual([es.lang, en.lang], ["es", "en"]);
  assert.ok(existsSync(new URL("../src/app" + es.start_url + "/route.ts", import.meta.url)));
  for (const { url } of es.shortcuts) assert.ok(existsSync(new URL("../src/app" + url + "/page.tsx", import.meta.url)), url);
});

test("lo que se instala (Rumbo, el escáner y una credencial) lleva un ícono que Android puede recortar sin cortar la marca", async () => {
  const { GET } = await import("../src/app/p/inicio/[id]/manifest.webmanifest/route.ts");
  const pass = await (await GET(new Request("https://rum.bo/"), { params: Promise.resolve({ id: "0b0e7a5c-1c2d-4e3f-8a9b-0c1d2e3f4a5b" }) })).json();
  const scanner = JSON.parse(read("public/scan/manifest.webmanifest"));
  for (const { short_name, icons } of [manifest("es"), scanner, pass]) {
    for (const { src, sizes } of icons.filter((icon) => icon.type === "image/png")) {
      const png = readFileSync(new URL("../public" + src, import.meta.url));
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
    }
    assert.ok(icons.some((icon) => icon.purpose === "maskable"), `${short_name}: sin uno así, Android le pone un borde blanco`);
  }

  // Android solo promete no tocar el círculo del medio, del 80 % del ancho: afuera no puede haber más que el fondo.
  const { data, info } = await loadSharp()(readFileSync(new URL("../public/instalar/icono-lleno-512.png", import.meta.url))).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const background = data.subarray(0, 3);
  for (let i = 0; i < info.width * info.height; i++) {
    const [x, y] = [(i % info.width) + 0.5 - info.width / 2, Math.floor(i / info.width) + 0.5 - info.height / 2];
    if (Math.hypot(x, y) > info.width * 0.4) assert.ok(data.subarray(i * 3, i * 3 + 3).equals(background), `la marca se sale del círculo en ${x}, ${y}`);
  }
});

test("la credencial y el escáner no ofrecen instalar toda la app", () => {
  assert.match(read("src/app/p/[passId]/page.tsx"), /manifest: null/);
  assert.match(read("src/app/p/guardada/page.tsx"), /manifest: null/);
  assert.match(read("src/app/scan/page.tsx"), /manifest: "\/scan\/manifest\.webmanifest"/);
});
