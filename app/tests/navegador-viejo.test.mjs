// Un celular viejo: un Android 5, que se quedó en Chrome 95, y un iPhone 7, en iOS 15. Una sola función que el navegador no trae alcanza para
// que la pantalla entera diga «Algo salió mal»: pasaba con la credencial, y no había QR. Next rellena algunas (at, hasOwn), y las demás no.
// La portada, que no pasa por Next, tiene su prueba aparte (portada-vieja.test.mjs), y las medidas de las hojas de estilo, alturas.test.mjs.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const { besideName } = await import("../src/components/pass/beside.ts");
const { mealName } = await import("../src/world/tables.ts");

/** Le saca al navegador lo que uno viejo no trae, hasta que termina la prueba. */
function without(t, ...missing) {
  for (const [owner, name] of missing) {
    const own = Object.getOwnPropertyDescriptor(owner, name);
    delete owner[name];
    t.after(() => Object.defineProperty(owner, name, own));
  }
}

/** Lo que llegó en 2022 o después, y Next no agrega. */
const NEW = /\.(findLast|findLastIndex|toSorted|toReversed|toSpliced)\(|\b(structuredClone)\(|\b(?:Object|Map)\.(groupBy)\(|\bPromise\.(withResolvers|try)\(|\bArray\.(fromAsync)\(/g;

test("lo que corre en el navegador no usa funciones que un celular de 2021 no trae, o pregunta antes si están", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const files = readdirSync(root, { recursive: true }).map((name) => name.replaceAll("\\", "/")).filter((name) => /\.tsx?$/.test(name) && !/^(?:server|app\/api)\//.test(name));
  assert.ok(files.length > 400, String(files.length));
  for (const file of files) {
    const code = readFileSync(join(root, file), "utf8");
    for (const [call, ...names] of code.matchAll(NEW)) {
      const name = names.find(Boolean);
      assert.match(code, new RegExp(`typeof [\\w.]*\\b${name} === "function"`), `${file}: ${call}…) no está en un celular viejo`);
    }
  }
});

test("sin esas funciones la credencial se mide y la pared sabe qué se está sirviendo", (t) => {
  without(t, [Array.prototype, "findLast"], [Array.prototype, "findLastIndex"]);
  assert.equal(besideName("María Fernanda Quispe Mamani")["data-long"], "2");
  const meal = (name, delivered) => ({ id: name, name, kind: "lunch", templateKey: null, delivered });
  assert.equal(mealName([meal("Desayuno", 40), meal("Almuerzo", 3), meal("Cena", 0)]), "Almuerzo");
});
