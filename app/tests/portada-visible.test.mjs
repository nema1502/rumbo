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
      playState: "paused", starts: 0, effect: { getComputedTiming: () => ({ endTime: 1000 }) },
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
  const reading = scenes[0];
  const replay = Object.assign(new EventTarget(), { hidden: true });
  const phrases = [];
  reading.classList.add("lectura");
  reading.querySelector = (selector) => selector === ".otra-vez" ? replay : { append: (...items) => phrases.push(...items) };
  reading.animate = () => ({ finished: Promise.resolve() });
  const vote = scenes[3];
  const flags = Object.assign(new EventTarget(), { dataset: {}, children: [] });
  const lights = [], effects = [];
  const animate = () => {
    const effect = { ...vote.animation, playState: "running", finished: new Promise(() => {}) };
    effects.push(effect);
    return effect;
  };
  const sky = { append: (light) => lights.push(light), querySelectorAll: () => lights };
  vote.querySelector = (selector) => ({ ".faroles": sky, ".banderas": flags })[selector] ?? node();
  vote.animate = animate;
  vote.getAnimations = () => [vote.animation, ...effects];
  const box = () => ({ x: 0, y: 0, width: 10, height: 10 });
  sky.getBoundingClientRect = box;
  flags.closest = () => ({ querySelector: () => ({ getBoundingClientRect: box }) });
  const sections = [{ ...node(), dataset: { cielo: "red" } }, ...scenes];
  const document = {
    ...node(), body: { ...node(), replaceChildren() {} }, documentElement: { classList: { contains: () => false } }, createElement: (tag) => tag !== "i" ? node() : {
      ...node(), animate, getBoundingClientRect: box, style: { setProperty() {}, getPropertyValue: () => "1" },
    },
    querySelector(selector) {
      if (selector === ".lectura") return reading;
      if (selector === ".voto") return vote;
      if (selector === "#isla-adentro") return { textContent: "34" };
      if (selector === ".isla-cupo") return { textContent: "60" };
      return node();
    },
    querySelectorAll(selector) {
      if (selector === ".escena") return scenes;
      if (selector === "main > section") return sections;
      return scenes.map((scene) => scene.picture);
    },
  };
  vm.runInNewContext(script, {
    document, addEventListener, IntersectionObserver, getComputedStyle: () => ({ getPropertyValue: () => "red" }), navigator: { connection: { saveData } },
    matchMedia: () => ({ matches: false }), performance, location: {}, scrollY: 0,
    window: {}, setTimeout: (callback, ms) => {
      if (ms === 2500) deadlines.push(callback);
      else queueMicrotask(callback);
    },
  });
  function show(target, isIntersecting, intersectionRatio = Number(isIntersecting)) {
    for (const observer of observers) if (observer.targets.has(target)) observer.callback([{ target, isIntersecting, intersectionRatio }]);
  }
  return { scenes, show, deadlines, replay, phrases, flags, lights, effects, send: (name, detail) => events.dispatchEvent(new CustomEvent(name, { detail })) };
}

test("una escena arranca con la mitad a la vista, no cuando asoma el borde, y después sigue mientras se vea algo", async () => {
  const { scenes: [, scene], show } = page();
  scene.image.resolve();
  for (const ratio of [0.02, 0.3, 0.49]) show(scene.picture, true, ratio);
  await settle();
  assert.equal(scene.animation.starts, 0);
  show(scene.picture, true, 0.5);
  await settle();
  assert.equal(scene.animation.starts, 1);
  show(scene.picture, true, 0.1);
  assert.equal(scene.animation.playState, "running");
  show(scene.picture, false);
  assert.equal(scene.animation.playState, "paused");
  show(scene.picture, true, 0.1);
  assert.equal(scene.animation.playState, "running");
});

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

test("si la lectura aparece en pausa se puede escanear otra vez al volver", async () => {
  const { scenes: [reading], replay, phrases, show, send } = page();
  send("rumbo:pausa", true);
  show(reading.picture, true);
  reading.image.resolve();
  await settle();
  assert.equal(reading.animation.starts, 0);
  assert.equal(replay.disabled, true);
  show(reading.picture, false);
  send("rumbo:pausa", false);
  show(reading.picture, true);
  await settle();
  assert.equal(replay.hidden, false);
  assert.equal(replay.disabled, false);
  assert.deepEqual(phrases.map((phrase) => phrase.textContent), ["Con vos ya somos 35.", "With you, we’re 35."]);
  replay.dispatchEvent(new Event("click"));
  assert.equal(reading.animation.starts, 1);
  await settle();
  assert.equal(replay.hidden, false);
});

test("la pausa no intenta llevar al final una animación sin fin", () => {
  const { scenes: [, scene], show, send } = page();
  scene.animation.effect.getComputedTiming = () => ({ endTime: Infinity });
  scene.animation.finish = () => assert.fail("una animación infinita no tiene último cuadro");
  send("rumbo:pausa", true);
  show(scene.picture, true);
  assert.equal(scene.animation.playState, "paused");
});

test("si se vota mientras llega la imagen, al salir se detienen el farol y su reloj", async () => {
  const { scenes, show, flags, effects } = page();
  const vote = scenes[3];
  show(vote.picture, true);
  flags.dispatchEvent(new Event("click"));
  assert.equal(effects.length, 2);
  show(vote.picture, false);
  vote.image.resolve();
  await settle();
  assert.deepEqual(effects.map((effect) => effect.playState), ["paused", "paused"]);
  assert.equal(vote.animation.starts, 0);
  show(vote.picture, true);
  await settle();
  assert.deepEqual(effects.map((effect) => effect.starts), [1, 1]);
  assert.equal(vote.animation.starts, 1);
});

test("la pausa a mano durante la espera no salta al final del voto en curso", async () => {
  const { scenes, show, send, flags, effects } = page();
  const vote = scenes[3];
  show(vote.picture, true);
  flags.dispatchEvent(new Event("click"));
  send("rumbo:pausa", true);
  vote.image.resolve();
  await settle();
  assert.deepEqual(effects.map((effect) => effect.playState), ["paused", "paused"]);
  send("rumbo:pausa", false);
  assert.deepEqual(effects.map((effect) => effect.starts), [1, 1]);
  assert.equal(vote.animation.starts, 0);
});

test("votar en pausa no enciende ni el farol ni el cambio de color de .recien::after", () => {
  const { scenes, show, send, flags, lights, effects } = page();
  send("rumbo:pausa", true);
  show(scenes[3].picture, true);
  flags.dispatchEvent(new Event("click"));
  assert.equal(effects.length, 0);
  assert.equal(lights.length, 1);
  assert.doesNotMatch(lights[0].className, /\brecien\b/);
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
