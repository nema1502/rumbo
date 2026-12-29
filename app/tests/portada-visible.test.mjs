import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const script = readFileSync(new URL("../../site/viaje.js", import.meta.url), "utf8");
const settle = () => new Promise((resolve) => setImmediate(resolve));

// El navegador decide cuándo llega cada imagen y cuándo una lámina entra o sale de la pantalla.
function page(saveData = false) {
  const deadlines = [];
  const observers = new Set();
  class IntersectionObserver {
    targets = new Set();
    constructor(callback, options = {}) { Object.assign(this, { callback, ...options }); observers.add(this); }
    observe(node) { this.targets.add(node); }
    unobserve(node) { this.targets.delete(node); }
    disconnect() { this.targets.clear(); }
  }
  const events = new EventTarget();
  const addEventListener = events.addEventListener.bind(events);
  const node = () => ({ dataset: {}, style: {}, addEventListener, setAttribute() {}, append() {}, querySelector: node });
  const scenes = Array.from({ length: 6 }, () => {
    const image = { ...Promise.withResolvers(), closest: () => null };
    image.decode = () => image.promise;
    const animation = {
      playState: "paused", starts: 0,
      play() { this.playState = "running"; this.starts++; },
      pause() { this.playState = "paused"; },
      finish() { this.playState = "finished"; },
    };
    const names = new Set();
    const scene = {
      ...node(), animation, image, dataset: { cielo: "blue" },
      matches: (selector) => names.has(selector.slice(1)),
      classList: { add: (name) => names.add(name), contains: (name) => names.has(name) },
      querySelectorAll: () => [image], getAnimations: () => [animation],
    };
    scene.picture = { closest: () => scene };
    return scene;
  });
  const sections = [{ ...node(), dataset: { cielo: "red" } }, ...scenes];
  const document = {
    ...node(), body: node(), documentElement: { classList: { contains: () => false } }, createElement: node,
    querySelectorAll(selector) {
      if (selector === ".escena") return scenes;
      if (selector === "main > section") return sections;
      return scenes.map((scene) => scene.picture);
    },
  };
  vm.runInNewContext(script, {
    document, addEventListener, IntersectionObserver, navigator: { connection: { saveData } },
    matchMedia: () => ({ matches: false }), performance, location: {}, scrollY: 0,
    window: {}, setTimeout: (callback, ms) => {
      if (ms === 2500) deadlines.push(callback);
      else queueMicrotask(callback);
    },
  });
  function show(target, isIntersecting) {
    for (const observer of observers) if (observer.targets.has(target)) observer.callback([{ target, isIntersecting, intersectionRatio: Number(isIntersecting) }]);
  }
  return { scenes, show, deadlines, send: (name, detail) => events.dispatchEvent(new CustomEvent(name, { detail })) };
}

test("si la imagen llega cuando ya pasó, arranca una sola vez al volver", async () => {
  const { scenes: [, scene], show } = page();
  show(scene.picture, true);
  show(scene.picture, false);
  scene.image.resolve();
  await settle();
  assert.equal(scene.animation.starts, 0);
  show(scene.picture, true);
  await settle();
  assert.equal(scene.animation.starts, 1);
  show(scene.picture, false);
  assert.equal(scene.animation.playState, "paused");
  scene.animation.currentTime = 300;
  show(scene.picture, true);
  assert.equal(scene.animation.playState, "running");
  assert.equal(scene.animation.currentTime, 300);
});

test("si vence la espera fuera de pantalla tampoco arranca; al volver rápido no se duplica", async () => {
  const { scenes: [, scene], show, deadlines } = page();
  for (const visible of [true, false, true, false]) show(scene.picture, visible);
  assert.equal(deadlines.length, 1);
  deadlines.shift()();
  await settle();
  assert.equal(scene.animation.starts, 0);
  show(scene.picture, true);
  assert.equal(scene.animation.playState, "running");
  scene.image.resolve();
  await settle();
  assert.equal(scene.animation.starts, 1);
});

test("sin ahorro se siguen adelantando sólo los dibujos de las dos primeras escenas", async () => {
  const { scenes, send } = page();
  send("load");
  await settle();
  assert.deepEqual(scenes.filter((scene) => scene.image.loading === "eager"), scenes.slice(0, 2));
});

test("la pausa durante la espera deja la escena legible, sin arrancar al llegar la imagen", async () => {
  const { scenes: [, scene], show, send } = page();
  show(scene.picture, true);
  send("rumbo:pausa", true);
  send("rumbo:pausa", false);
  scene.image.resolve();
  await settle();
  assert.equal(scene.animation.playState, "finished");
  assert.equal(scene.animation.starts, 0);
});

test("volver a la escena no anula la pausa a mano", async () => {
  const { scenes: [, scene], show, send } = page();
  show(scene.picture, true);
  scene.image.resolve();
  await settle();
  send("rumbo:pausa", true);
  show(scene.picture, false);
  show(scene.picture, true);
  await settle();
  assert.equal(scene.animation.playState, "paused");
  send("rumbo:pausa", false);
  assert.equal(scene.animation.playState, "running");
});

test("con ahorro de datos sólo se preparan la actual y la siguiente, también al subir", async () => {
  const { scenes, show, send } = page(true);
  send("load");
  await settle();
  assert.ok(scenes.slice(1).every((scene) => !scene.image.loading && scene.style.contentVisibility !== "visible"));
  for (const index of [3, 1]) {
    show(scenes[index], true);
    await settle();
    assert.deepEqual(scenes.filter((scene) => scene.style.contentVisibility === "visible"), scenes.slice(index, index + 2));
    assert.equal(scenes[index + 1].image.loading, "eager");
    show(scenes[index], false);
  }
});
