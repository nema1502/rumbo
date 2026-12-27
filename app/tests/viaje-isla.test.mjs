// El viaje de la lista de eventos a la página de uno: la isla que se tocó es la que se agranda. Con un navegador de mentira: qué
// se le pide a la cámara, y que donde no se puede, o si se pidió menos movimiento, el enlace abra como cualquiera.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

const { arrive, plazaIn, travelToPage } = await import("../src/components/album/travel.ts");

const antes = Object.fromEntries(["document", "matchMedia"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
afterEach(() => {
  for (const [name, own] of Object.entries(antes)) own ? Object.defineProperty(globalThis, name, own) : delete globalThis[name];
});

/** Una caja con una isla dibujada adentro, a esa escala y con su centro en ese punto. */
const cajaCon = (matriz) => ({
  querySelector: (selector) => (selector === ".flat:not(.flat-sky)" ? matriz && { getScreenCTM: () => matriz } : selector === ".hour-sky rect" ? { getAttribute: () => "#6d3f73" } : assert.fail(selector)),
});
const CHICA = { a: 0.4, d: 0.4, e: 100, f: 500 };
const GRANDE = { a: 1.2, d: 1.2, e: 195, f: 600 };

/** Un navegador que anota lo que se le pide. `llega`: si la página nueva entra a tiempo. */
function navegador({ sabeViajar = true, quieto = false, llega = true } = {}) {
  const estilos = new Map();
  const raiz = { dataset: {}, style: { setProperty: (name, value) => estilos.set(name, value), removeProperty: (name) => estilos.delete(name) } };
  let pantalla = CHICA;
  globalThis.matchMedia = () => ({ matches: quieto });
  globalThis.document = { documentElement: raiz, querySelector: () => cajaCon(pantalla) };
  const viaje = { termino: null };
  if (sabeViajar) {
    globalThis.document.startViewTransition = (cambiar) => {
      viaje.termino = cambiar();
      return { finished: viaje.termino, ready: viaje.termino };
    };
  }
  const pedidos = [];
  const push = () => {
    pedidos.push("push");
    if (llega) queueMicrotask(() => ((pantalla = GRANDE), arrive()));
  };
  return { estilos, raiz, viaje, pedidos, push };
}

test("la plaza de una isla se encuentra donde esté y del tamaño que esté", () => {
  assert.deepEqual(plazaIn(cajaCon(CHICA)), { x: 100 - 56 * 0.4, y: 500 - 37 * 0.4, width: 112 * 0.4, height: 74 * 0.4 });
  assert.equal(plazaIn(cajaCon(null)), null);
  assert.equal(plazaIn(null), null);
  // Recién puesta o escondida todavía no mide nada.
  assert.equal(plazaIn(cajaCon({ a: 0, d: 0, e: 0, f: 0 })), null);
});

test("la cámara se mete en la isla que se tocó y sale en la misma, en grande", async () => {
  const nav = navegador();
  assert.equal(travelToPage(cajaCon(CHICA), nav.push), true);
  assert.deepEqual([nav.estilos.get("--travel-sky"), nav.raiz.dataset.travelSky], ["#6d3f73", ""], "en los bordes sigue el cielo de esa isla");
  await nav.viaje.termino;
  assert.deepEqual(nav.pedidos, ["push"]);
  assert.equal(Number(nav.estilos.get("--sale-s")).toFixed(3), "3.000", "de 0,4 a 1,2");
  // Con esa escala y ese corrimiento, el centro de la isla chica cae en el centro de la grande.
  const [escala, x, y] = ["--sale-s", "--sale-x", "--sale-y"].map((name) => parseFloat(nav.estilos.get(name)));
  assert.deepEqual([Math.round(100 * escala + x), Math.round(500 * escala + y)], [195, 600]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([nav.estilos.has("--travel-sky"), nav.raiz.dataset], [false, {}], "al terminar no queda nada puesto");
});

test("si la página no llegó a tiempo no se mueve nada, y el navegador queda libre", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const nav = navegador({ llega: false });
  assert.equal(travelToPage(cajaCon(CHICA), nav.push), true);
  t.mock.timers.tick(1000);
  await nav.viaje.termino;
  assert.equal(nav.estilos.get("--sale-s"), "1");
  assert.deepEqual([nav.estilos.get("--sale-x"), nav.estilos.get("--sale-y")], ["0px", "0px"]);
  assert.equal(nav.raiz.dataset.travelSky, undefined, "la lista sigue ahí: no se apaga");
});

test("sin View Transitions, con menos movimiento o sin una isla, no viaja: el enlace abre como cualquiera", () => {
  for (const [porque, opciones, caja] of [
    ["el navegador no sabe", { sabeViajar: false }, cajaCon(CHICA)],
    ["se pidió menos movimiento", { quieto: true }, cajaCon(CHICA)],
    ["no hay isla", {}, cajaCon(null)],
  ]) {
    const nav = navegador(opciones);
    assert.equal(travelToPage(caja, nav.push), false, porque);
    assert.deepEqual(nav.pedidos, [], porque);
  }
});
