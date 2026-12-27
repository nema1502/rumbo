// Rumbo se instala en el celular desde cualquier página, menos donde se instala otra cosa: el escáner y la credencial.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const manifest = (lang) => JSON.parse(read(`public/instalar/rumbo.${lang}.webmanifest`));

test("lo que se instala es lo mismo en los dos idiomas, y todo lo que nombra existe", () => {
  const [es, en] = [manifest("es"), manifest("en")];
  const shape = ({ id, start_url, scope, display, icons, shortcuts }) => ({ id, start_url, scope, display, icons, urls: shortcuts.map((s) => s.url) });
  assert.deepEqual(shape(es), shape(en));
  assert.deepEqual([es.lang, en.lang], ["es", "en"]);
  assert.ok(existsSync(new URL("../src/app" + es.start_url + "/route.ts", import.meta.url)));
  for (const { url } of es.shortcuts) assert.ok(existsSync(new URL("../src/app" + url + "/page.tsx", import.meta.url)), url);
  for (const { src, sizes } of es.icons) {
    const png = readFileSync(new URL("../public" + src, import.meta.url));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
  assert.ok(es.icons.some((icon) => icon.purpose === "maskable"), "sin uno así, Android le pone un borde blanco");
});

test("la credencial y el escáner no ofrecen instalar toda la app", () => {
  assert.match(read("src/app/p/[passId]/page.tsx"), /manifest: null/);
  assert.match(read("src/app/p/guardada/page.tsx"), /manifest: null/);
  assert.match(read("src/app/scan/page.tsx"), /manifest: "\/scan\/manifest\.webmanifest"/);
});
