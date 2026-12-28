// La página que dibuja el video: recibe lo filmado una vez, y después el guion le pide cuadro por cuadro (compose.mjs).
import { Take, allOpen } from "./kit.js";
import * as scenes from "./scenes.js";

const stage = document.querySelector("#stage");
let film, frame;
const built = new Map();

/** `film`: las tomas, los textos y los dibujos. `frame`: el tamaño del cuadro. */
window.load = async (given, size) => {
  frame = { ...size, isTall: size.height > size.width };
  film = { ...given, takes: Object.fromEntries(Object.entries(given.takes).map(([name, take]) => [name, new Take(take)])) };
  Object.assign(stage.style, { width: `${frame.width}px`, height: `${frame.height}px` });
  await Promise.all(["800 100px Bricolage", "600 40px Inter"].map((font) => document.fonts.load(font)));
};

const sceneOf = (name) => {
  if (!built.has(name)) {
    const root = document.createElement("section");
    stage.append(root);
    built.set(name, { root, ...scenes[name](root, film, frame) });
  }
  return built.get(name);
};

/** Lo que dura esa escena, qué suena en ella y en qué ratos cambia de a poco el cuadro entero. */
window.about = (name) => {
  const { seconds, beats = [], fades = [] } = sceneOf(name);
  return { seconds, beats, fades };
};

/** Deja en pantalla ese instante de esa escena, con todo ya abierto. */
window.show = async (name, t) => {
  const scene = sceneOf(name);
  for (const [other, { root }] of built) root.toggleAttribute("data-on", other === name);
  scene.draw(t);
  await allOpen();
};
