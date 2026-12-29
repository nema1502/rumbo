// El mapa simple (src/world/simple-map.ts): dónde viene puesto solo, que manda lo que se eligió, y que ahí el motor no se baja ni al
// adelantarlo ni al abrir la isla. Con un navegador de mentira; que en la red no salga ningún pedido se mira en uno de verdad.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { dibujar } = await import("./lib/dibujar.mjs");
const { ChooseEvent } = await import("../src/components/world/build/ChooseEvent.tsx");
const { MoreCard } = await import("../src/components/world/build/cards/MoreCard.tsx");
const { FlatMap, FlatSky } = await import("../src/world/FlatMap.tsx");
const { defaultLook } = await import("../src/world/templates.ts");

const antes = Object.fromEntries(["navigator", "localStorage", "document", "window"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
afterEach(() => {
  for (const [name, own] of Object.entries(antes)) own ? Object.defineProperty(globalThis, name, own) : delete globalThis[name];
});

let vez = 0;
/** Un aparato, y la página recién abierta en él. `guarda`: lo que ya tenía guardado, o null si no deja guardar nada. */
async function abrir({ memoria, ahorro, guarda = {} } = {}) {
  const guardado = guarda && new Map(Object.entries(guarda));
  const poner = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, value });
  poner("navigator", { deviceMemory: memoria, connection: ahorro === undefined ? undefined : { saveData: ahorro } });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      if (!guardado) throw new Error("bloqueado");
      return { getItem: (key) => guardado.get(key) ?? null, setItem: (key, value) => void guardado.set(key, value), removeItem: (key) => void guardado.delete(key) };
    },
  });
  return { ...(await import(`../src/world/simple-map.ts?${++vez}`)), guardado };
}

test("viene puesto con el ahorro de datos, con poca memoria o donde el motor ya no llegó, y en lo demás no", async () => {
  for (const [aparato, simple] of [
    [{}, false],
    [{ memoria: 8, ahorro: false }, false],
    [{ memoria: 4 }, false],
    [{ memoria: 2 }, true],
    [{ memoria: 8, ahorro: true }, true],
    [{ memoria: 8, guarda: { "rumbo.mapa.noLlega": "1" } }, true],
    // Lo que se eligió manda, para los dos lados
    [{ memoria: 1, ahorro: true, guarda: { "rumbo.mapa": "3d" } }, false],
    [{ memoria: 8, guarda: { "rumbo.mapa": "simple" } }, true],
    [{ memoria: 8, guarda: { "rumbo.mapa": "otra cosa" } }, false],
  ]) assert.equal((await abrir(aparato)).isMapSimple(), simple, JSON.stringify(aparato));
});

test("se elige antes de que baje el motor, al elegir qué armar, y también armando, en las opciones", () => {
  for (const [lang, nombre] of [["es", "Mapa simple"], ["en", "Simple map"]]) {
    for (const html of [dibujar(ChooseEvent, { title: null, kept: {}, without: [], onChoose() {} }, lang), dibujar(MoreCard, { onSave() {}, onClose() {} }, lang)]) {
      const [boton] = /<button[^>]*role="switch".*?<\/button>/s.exec(html);
      assert.match(boton, /aria-checked="false"/, "el servidor no sabe qué aparato es: lo pone el navegador");
      assert.match(boton, /aria-description="[^"]{20,}"/, "qué se gana, para quien no lo ve");
      assert.ok(boton.includes(nombre), `${lang}: ${boton}`);
    }
  }
});

test("dibujada con el mapa simple, la isla es de noche: el aro negro con su filo de oro, los lugares prendidos y las estrellas", () => {
  for (const tipo of ["meetup", "hackaton"]) {
    const look = defaultLook(tipo);
    const isla = (extra) => dibujar(FlatMap, { look, places: ["food", "coffee"], ...extra });
    const noche = isla({ light: "eclipse", ringLights: true });
    for (const color of ["#0d0c11", "#c2831d", "#ffb84d"]) assert.ok(noche.includes(color), `${tipo}: falta ${color}`);
    assert.ok(!isla({ light: "day" }).includes("#c2831d"));
    const cielo = dibujar(FlatSky, { look, light: "eclipse" });
    assert.match(cielo, /fill="#070a12".*stroke="#f5c451"/s, `${tipo}: el cielo es casi negro, con estrellas de oro`);
  }
});

test("lo elegido queda en este aparato y, si el navegador no deja guardar, vale para esta página", async () => {
  const { chooseSimpleMap, isMapSimple, noteStruggle, guardado } = await abrir({ memoria: 8 });
  chooseSimpleMap(true);
  assert.deepEqual([isMapSimple(), guardado.get("rumbo.mapa")], [true, "simple"]);
  chooseSimpleMap(false);
  noteStruggle();
  assert.deepEqual([isMapSimple(), guardado.get("rumbo.mapa")], [false, "3d"], "quien pidió el 3D lo tiene, aunque una vez no haya llegado");

  const sinGuardar = await abrir({ guarda: null });
  assert.equal(sinGuardar.isMapSimple(), false);
  sinGuardar.chooseSimpleMap(true);
  assert.equal(sinGuardar.isMapSimple(), true);
});

test("con el mapa simple no se adelanta el motor, y al abrir la isla ni se pregunta por la placa", async (t) => {
  const { warmUpEngine, wantsEngine } = await import("../src/world/useWorldEngine.ts");
  const pedidos = [];
  Object.assign(globalThis, { window: globalThis, requestIdleCallback: (load) => pedidos.push(load), cancelIdleCallback: () => {} });
  t.after(() => ["requestIdleCallback", "cancelIdleCallback"].forEach((name) => delete globalThis[name]));
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => assert.fail("preguntó por la placa") } });
  await abrir({ memoria: 2 });
  warmUpEngine()();
  assert.equal(wantsEngine(), false);
  await abrir({ memoria: 8, guarda: { "rumbo.mapa": "simple" } });
  warmUpEngine()();
  assert.equal(wantsEngine(), false);
  // Con ahorro de datos y el 3D elegido, se baja recién al abrir la isla: acá no se adelanta nada
  await abrir({ memoria: 8, ahorro: true, guarda: { "rumbo.mapa": "3d" } });
  warmUpEngine()();
  assert.equal(pedidos.length, 0);
  await abrir({ memoria: 8 });
  warmUpEngine()();
  assert.equal(pedidos.length, 1, "en los demás se sigue adelantando");
});
