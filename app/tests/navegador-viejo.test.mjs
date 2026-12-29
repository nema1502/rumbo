// Un celular viejo: un Android 5, que se quedó en Chrome 95, y un iPhone 7, en iOS 15. Una sola función que el navegador no trae alcanza para
// que la pantalla entera diga «Algo salió mal»: pasaba con la credencial, y no había QR. Next rellena algunas (at, hasOwn), y las demás no.
// La portada, que no pasa por Next, tiene su prueba aparte (portada-vieja.test.mjs), y las medidas de las hojas de estilo, alturas.test.mjs.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const { besideName } = await import("../src/components/pass/beside.ts");
const { measureClockOffset } = await import("../src/lib/reloj.ts");
const { roundBox } = await import("../src/lib/round-box.ts");
const { timeLimit } = await import("../src/lib/time-limit.ts");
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
const NEW = /\.(findLast|findLastIndex|toSorted|toReversed|toSpliced|roundRect)\(|\b(structuredClone)\(|\bAbortSignal\.(timeout|any)\(|\b(?:Object|Map)\.(groupBy)\(|\bPromise\.(withResolvers|try)\(|\bArray\.(fromAsync)\(/g;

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

test("sin esas funciones la credencial se mide, la pared sabe qué se está sirviendo y la hora se corrige", async (t) => {
  without(t, [Array.prototype, "findLast"], [Array.prototype, "findLastIndex"], [AbortSignal, "timeout"]);
  assert.equal(besideName("María Fernanda Quispe Mamani")["data-long"], "2");
  const meal = (name, delivered) => ({ id: name, name, kind: "lunch", templateKey: null, delivered });
  assert.equal(mealName([meal("Desayuno", 40), meal("Almuerzo", 3), meal("Cena", 0)]), "Almuerzo");
  // El QR cambia con la hora del servidor: sin la medida, un celular atrasado mostraba uno vencido
  const server = async () => ({ ok: true, json: async () => ({ now: 1_800_000_000_000 }) });
  assert.equal(await measureClockOffset(server, () => 1_800_000_000_000 - 600_000), 600_000);
});

test("un pedido colgado se corta igual, con lo que trae el navegador o con un reloj", async (t) => {
  /** El reloj de AbortSignal.timeout no mantiene vivo al proceso: acá lo mantiene este. */
  const alive = setInterval(() => {}, 1000);
  t.after(() => clearInterval(alive));
  const isCut = (signal) => new Promise((done) => signal.addEventListener("abort", () => done(true)));
  assert.equal(await isCut(timeLimit(20)), true);
  without(t, [AbortSignal, "timeout"]);
  const limit = timeLimit(20);
  assert.equal(limit.aborted, false);
  assert.equal(await isCut(limit), true);
});

test("las puntas redondas salen iguales donde el lienzo no las sabe hacer", () => {
  const pen = (extra) => {
    const calls = [];
    const note = (name) => (...args) => void calls.push([name, ...args]);
    return { calls, moveTo: note("moveTo"), arcTo: note("arcTo"), closePath: note("closePath"), ...extra?.(note) };
  };
  const modern = pen((note) => ({ roundRect: note("roundRect") }));
  roundBox(modern, 10, 20, 100, 60, 12);
  assert.deepEqual(modern.calls, [["roundRect", 10, 20, 100, 60, 12]]);
  const old = pen();
  roundBox(old, 10, 20, 100, 60, 12);
  assert.deepEqual(old.calls, [["moveTo", 22, 20], ["arcTo", 110, 20, 110, 80, 12], ["arcTo", 110, 80, 10, 80, 12], ["arcTo", 10, 80, 10, 20, 12], ["arcTo", 10, 20, 110, 20, 12], ["closePath"]]);
  const low = pen();
  roundBox(low, 0, 0, 100, 20, 17);
  assert.deepEqual(low.calls[1], ["arcTo", 100, 0, 100, 20, 10], "una punta no pasa de la mitad del alto");
});
