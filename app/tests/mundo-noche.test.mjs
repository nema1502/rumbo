// La noche de fin de año entera, segundo por segundo, sobre la isla de verdad y sin placa de video: que nada se rompa en el camino, que los
// puestos, el año y el saludo se corran cuando toca, y que al terminar la isla quede igual que en cualquier otra noche.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import "./lib/azar.mjs";

/** Un lienzo de mentira: acepta todo lo que se le pide, y no dibuja nada. Si le preguntan un número, es uno. */
const ANSWERS = { measureText: () => ({ width: 10 }), [Symbol.toPrimitive]: () => 1 };
const paper = new Proxy(() => paper, { get: (_, name) => ANSWERS[name] ?? paper, set: () => true });

let modules;
before(async () => {
  Object.assign(globalThis, {
    Path2D: class {},
    document: { createElement: () => ({ getContext: () => paper }), fonts: { load: async () => [], ready: Promise.resolve() } },
  });
  const [{ Island }, { NewYear }, { railAt }, { LIVE_TURN }, { orbit }, { island }, { createPerson }, { randomLook }] = await Promise.all([
    import("../src/world/engine/island.ts"),
    import("../src/world/engine/midnight/new-year.ts"),
    import("../src/world/engine/view/rail.ts"),
    import("../src/world/engine/view/shots.ts"),
    import("../src/world/engine/themes/orbit/index.ts"),
    import("../src/world/engine/themes/island/index.ts"),
    import("../src/world/engine/crowd/person.ts"),
    import("../src/world/engine/crowd/wardrobe.ts"),
  ]);
  modules = { Island, NewYear, railAt, LIVE_TURN, themes: [orbit, island], createPerson, randomLook };
});
after(() => ["Path2D", "document"].forEach((name) => delete globalThis[name]));

const FRAME = 0.1;
const PLACES = ["gate", "food", "coffee", "stage"];
/** Cuatro cifras de un foco cada una: alcanza para escribir un año. */
const LETTERING = { dots: [0, 1, 2, 3].map((digit) => ({ x: digit * 0.7 - 1, y: 0, digit })), width: 2.7 };

/** Una isla con gente adentro, y su noche. `at` la lleva a un segundo. */
function party(theme) {
  const { Island, NewYear, railAt, LIVE_TURN, createPerson, randomLook } = modules;
  const island = new Island(theme, 4, () => {});
  for (const id of PLACES) island.site(id).place();
  for (let i = 0; i < 6; i++) {
    const person = createPerson("inside", randomLook(), { x: i - 3, y: 0, z: 4, heading: Math.PI });
    island.crowd.add(person);
  }
  const view = { turn: LIVE_TURN, tilt: 0.3, aspect: 16 / 9 };
  const pass = (time) => {
    island.step({ dt: FRAME, time, night: island.lighting.night, still: false }, view);
    island.upload(time, true, null);
  };
  for (let i = 0; i < 80; i++) pass(i * FRAME);
  const thumps = [];
  let now = -65;
  const start = () => new NewYear(island, LETTERING, () => thumps.push(Math.round(now * 10) / 10));
  const at = (newYear, second) => {
    while (now < second - FRAME / 2) {
      now += FRAME;
      newYear.step(now, LIVE_TURN, { rail: railAt(now, { aspect: 16 / 9, hasPeople: true, still: false }), hasPeople: true });
      pass(100 + now);
    }
  };
  return { island, start, at, thumps };
}

/** Todo lo que esa noche toca de la isla. */
function lookOf(island) {
  const { materials, lighting, places, terrain, vessel, garland } = island;
  const wet = terrain.wet.uniforms.uWet.value;
  return {
    materials: [materials.gilt.value, materials.golden.value, materials.edge.uniforms.uEdge.value, materials.windowShare, wet],
    sites: PLACES.map((id) => island.site(id).object.visible),
    lights: lighting.objects.map(({ intensity }) => intensity),
    rest: [vessel.object.visible, places.gate.lampSize, garland.object.children.at(-1).visible, island.joy, island.posing, island.held, island.bubbles.hidden, lighting.mood],
  };
}

test("la noche entera corre sin un error en los dos mundos, y después la isla es la de siempre", () => {
  for (const theme of modules.themes) {
    const { island, start, at, thumps } = party(theme);
    const usual = lookOf(island);
    const newYear = start();
    newYear.showAll();
    at(newYear, 60);
    assert.deepEqual(thumps, [0.5, 7.9, 37.5], "el trueno, la aguja y el último");
    newYear.leave();
    assert.deepEqual(lookOf(island), usual, theme.id);
  }
});

test("entre la gente no quedan puestos ni quienes atienden; desde el cielo están, y el año y el saludo no", () => {
  const { island, start, at } = party(modules.themes[0]);
  const newYear = start();
  const stands = () => ["food", "coffee", "stage"].map((id) => island.site(id).object.visible);
  at(newYear, -12);
  assert.deepEqual([stands(), newYear.showsYear], [[true, true, true], true]);
  at(newYear, -5);
  assert.deepEqual(stands(), [false, false, false]);
  assert.ok(island.site("gate").object.visible, "la puerta queda");
  assert.ok(island.site("stage").placed, "y los puestos siguen puestos: solo no se ven");
  at(newYear, 7);
  assert.deepEqual([stands(), newYear.showsYear, island.vessel.object.visible], [[true, true, true], false, false]);
  at(newYear, 11);
  assert.deepEqual([stands(), newYear.showsYear, island.posing, island.vessel.object.visible], [[false, false, false], true, true, false]);
  at(newYear, 20);
  assert.deepEqual([stands(), island.vessel.object.visible], [[true, true, true], true], "la nave vuelve a dar vueltas mientras la cámara vuela por afuera");
  assert.equal(island.site("vote").object.visible, false, "y lo que no estaba puesto no aparece");
});

test("el saludo no se ve desde el cielo, queda en brasa cuando parece que terminó, vuelve de golpe y se va mientras la cámara se aleja", () => {
  const { start, at } = party(modules.themes[0]);
  const newYear = start();
  const seen = [4, 7, 11, 36, 37.2, 38.8, 39.5, 40].map((second) => {
    at(newYear, second);
    return Math.round(newYear.greeting * 100) / 100;
  });
  assert.deepEqual(seen.filter((_, i) => i !== 6), [1, 0, 1, 0.42, 1, 1, 0]);
  assert.ok(seen[6] > 0.2 && seen[6] < 0.8, `de a poco: ${seen[6]}`);
});

test("desde que baja la cámara y hasta que vuelve la noche no se ve ni un globo sobre la gente", () => {
  const { island, start, at } = party(modules.themes[0]);
  const newYear = start();
  for (const [second, hidden] of [[-31, false], [-29, true], [-5, true], [0.2, true], [20, true], [42, true], [44, false]]) {
    at(newYear, second);
    assert.equal(island.bubbles.hidden, hidden, `a los ${second}`);
  }
});

test("la isla se va al negro y oro mientras baja la cámara, y el bronce queda toda la noche", () => {
  const { island, start, at } = party(modules.themes[0]);
  const newYear = start();
  const { gilt, golden } = island.materials;
  at(newYear, -29);
  assert.deepEqual([gilt.value, golden.value], [0, 0], "hasta ahí, la de siempre");
  at(newYear, -21);
  assert.ok(gilt.value > 0.2 && gilt.value < 0.8 && golden.value > 0.3, "de a poco");
  at(newYear, 3);
  assert.ok(gilt.value > 0.95 && golden.value === 1);
  at(newYear, 60);
  assert.ok(gilt.value > 0.5 && gilt.value < 0.75);
});

test("el haz del observatorio, o el del faro, no cruza por delante del número ni del año, y después vuelve", () => {
  for (const theme of modules.themes) {
    const { island, start, at } = party(theme);
    const site = island.site("vote");
    site.place();
    const rays = [];
    site.object.traverse((part) => part.userData.isRay && rays.push(part.material.color));
    assert.equal(rays.length, 1, theme.id);
    const [usual] = rays.map((color) => color.clone());
    const newYear = start();
    const light = (second) => (at(newYear, second), rays[0].r / usual.r);
    assert.equal(light(-40), 1, "lejos de las doce, como siempre");
    for (const second of [-12, 0.3, 15, 25, 36, 38]) assert.ok(light(second) < 0.1, `${theme.id}, a los ${second}: ${light(second)}`);
    assert.ok(light(50) > 0.3, "en la noche dorada vuelve, más suave");
    newYear.leave();
    assert.ok(rays[0].equals(usual), theme.id);
  }
});
