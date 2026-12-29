// Compartir la credencial encendida: ni la imagen ni el video se arman hasta que alguien lo pide, de a uno por vez, y siempre hay algo
// listo para mandar con un toque nuevo. Es el trabajo de verdad (glow/useStory.ts), con el reloj en la mano; cuántos cuadros se
// codifican y qué archivo sale se miró aparte, en un Chrome.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";

const settle = () => new Promise((done) => setImmediate(done));
let page;
beforeEach(() => {
  page = Object.assign(new EventTarget(), { hidden: false });
  globalThis.document = page;
});
afterEach(() => delete globalThis.document);
const cover = (hidden) => {
  page.hidden = hidden;
  page.dispatchEvent(new Event("visibilitychange"));
};

/** La credencial que se ve (`worn`), y un anotador de cada trabajo. Cada uno termina cuando la prueba lo dice. Con `fails`, la imagen no sale. */
function card(worn = { finish: "black", hasSeal: false }) {
  const log = [];
  const films = [];
  const maker = {
    isCurrent: ({ finish, hasSeal }) => finish === worn.finish && hasSeal === worn.hasSeal,
    picture: async () => {
      log.push(`imagen ${worn.finish}${worn.hasSeal ? " con medalla" : ""}`);
      if (worn.fails) throw new Error("no hay memoria");
      return { ...worn, sheet: {}, file: { name: "rumbo.jpg" } };
    },
    film: (story, signal, onStep) => {
      log.push("video");
      const own = Promise.withResolvers();
      let isDone = false;
      signal.addEventListener("abort", () => isDone || (log.push("se corta"), own.resolve(null)));
      films.push({ onStep, signal, resolve: (file) => ((isDone = true), own.resolve(file)) });
      return own.promise;
    },
  };
  const hook = componente("components/pass/glow/useStory.ts");
  /** React vuelve a dibujar cuando algo cambia: acá, dos vueltas y lo que quedó pendiente. */
  const now = async () => {
    for (let i = 0; i < 3; i++) (hook.render("useStory", maker), await settle());
    return hook.render("useStory", maker);
  };
  return { worn, log, films, now, hook };
}

test("hasta que alguien toca Compartir no se arma nada, pase el tiempo que pase", async () => {
  const { log, now, hook } = card();
  const { isOpen, story, film } = await now();
  assert.deepEqual([isOpen, story, film, log], [false, null, null, []]);
  assert.equal(hook.timers.length, 0, "tampoco hay un reloj esperando para empezar");
});

test("al tocar se abre en el acto; la imagen sale primero y ya se puede mandar, y el video ocupa su lugar", async () => {
  const { log, films, now } = card();
  (await now()).open();
  let view = await now();
  assert.deepEqual([view.isOpen, view.story.file.name, view.film, view.isFilming], [true, "rumbo.jpg", null, true]);
  const bar = { style: { setProperty: (name, value) => (bar[name] = value) } };
  view.meter.current = bar;
  films[0].onStep(0.5);
  assert.equal(bar["--done"], "0.500");
  films[0].resolve({ name: "rumbo.mp4" });
  view = await now();
  assert.deepEqual([view.film.name, view.isFilming, log], ["rumbo.mp4", false, ["imagen black", "video"]]);
  // Cerrar y volver a abrir muestra lo mismo, sin hacerlo de nuevo
  view.close();
  (await now()).open();
  assert.equal((await now()).film.name, "rumbo.mp4");
  assert.equal(log.length, 2);
});

test("si se cierra o se tapa la página, el video se corta; al volver sigue por lo que faltaba, y nunca hay dos a la vez", async () => {
  const { log, films, now } = card();
  (await now()).open();
  await now();
  cover(true);
  assert.equal((await now()).isFilming, false);
  assert.deepEqual(log, ["imagen black", "video", "se corta"]);
  cover(false);
  assert.equal((await now()).isFilming, true);
  (await now()).close();
  await now();
  assert.deepEqual(log, ["imagen black", "video", "se corta", "video", "se corta"], "la imagen se hizo una sola vez");
  assert.ok(films.every(({ signal }) => signal.aborted));
  // Cerrar y abrir en el mismo instante tampoco empieza el segundo antes de que el primero suelte todo
  (await now()).open();
  const view = await now();
  assert.equal(log.filter((what) => what === "video").length - log.filter((what) => what === "se corta").length, 1);
  view.close();
});

test("lleva el acabado y la medalla que tiene puestos al tocar: si cambiaron, se hace otra", async () => {
  const { worn, log, films, now } = card();
  (await now()).open();
  await now();
  films[0].resolve({ name: "rumbo.mp4" });
  // Mientras la está mirando le llega la medalla: esa no se cambia por otra
  worn.hasSeal = true;
  const seen = await now();
  assert.equal(seen.story.hasSeal, false);
  seen.close();
  (await now()).open();
  assert.equal((await now()).story.hasSeal, true);
  worn.finish = "chrome";
  (await now()).close();
  (await now()).open();
  const { story, film } = await now();
  assert.deepEqual([story.finish, film], ["chrome", null], "el video de la otra ya no sirve");
  assert.deepEqual(log.filter((what) => what.startsWith("imagen")), ["imagen black", "imagen black con medalla", "imagen chrome con medalla"]);
});

test("si el celular no puede hacer el video queda la imagen, y no se lo vuelve a intentar cada vez", async () => {
  const { log, films, now } = card();
  (await now()).open();
  await now();
  films[0].resolve(null);
  const view = await now();
  assert.deepEqual([view.story.file.name, view.film, view.isFilming], ["rumbo.jpg", null, false]);
  view.close();
  (await now()).open();
  await now();
  assert.equal(log.filter((what) => what === "video").length, 1);
});

test("si la imagen no sale, la ventana no se cierra sola: se queda, no insiste, y se la puede pedir de nuevo", async () => {
  const { worn, log, now } = card({ finish: "black", hasSeal: false, fails: true });
  (await now()).open();
  let view = await now();
  assert.deepEqual([view.isOpen, view.hasFailed, view.story, view.isFilming, log], [true, true, null, false, ["imagen black"]]);
  worn.fails = false;
  view.open();
  view = await now();
  assert.deepEqual([view.isOpen, view.hasFailed, view.story.file.name, view.isFilming], [true, false, "rumbo.jpg", true]);
  // Y si se la cierra sin haber salido, al volver a abrirla empieza de cero
  const again = card({ finish: "black", hasSeal: false, fails: true });
  (await again.now()).open();
  (await again.now()).close();
  assert.equal((await again.now()).isOpen, false);
  (await again.now()).open();
  assert.deepEqual([(await again.now()).hasFailed, again.log.length], [true, 2]);
});

test("la ventana manda lo que se ve con un toque nuevo, y mientras no hay nada el botón lo dice", (t) => {
  const { render } = componente("components/pass/glow/StoryDialog.tsx", { "@/i18n/client.tsx": { useT: () => (key) => key }, "@/world/icons.tsx": { Icon: "Icon" } });
  const shared = [];
  const own = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { canShare: () => true, share: async ({ files }) => void shared.push(files[0].name) } });
  t.after(() => Object.defineProperty(globalThis, "navigator", own));
  const drawn = (hand) => nodes(render("StoryDialog", { meter: { current: null }, open() {}, close() {}, dropFilm() {}, story: null, hasFailed: false, film: null, isFilming: false, ...hand }));
  const button = (hand) => drawn(hand).find((node) => node.props?.className?.includes("boton-primario"));
  const sheet = { setAttribute() {}, remove() {} };
  const empty = button({});
  assert.deepEqual([empty.props["aria-disabled"], empty.props.children], [true, "pase.espera"]);
  empty.props.onClick();
  const picture = button({ story: { sheet, file: { name: "rumbo.jpg" } }, isFilming: true });
  assert.deepEqual([picture.props["aria-disabled"], picture.props.children], [false, "pase.compartir"]);
  picture.props.onClick();
  button({ story: { sheet, file: { name: "rumbo.jpg" } }, film: { name: "rumbo.mp4" } }).props.onClick();
  assert.deepEqual(shared, ["rumbo.jpg", "rumbo.mp4"]);
  // Si no salió, lo dice y el mismo botón la intenta de nuevo
  let times = 0;
  const failed = { hasFailed: true, open: () => times++ };
  assert.equal(drawn(failed).find((node) => node.props?.role === "alert").props.children, "pase.imagen.error");
  assert.deepEqual([button(failed).props["aria-disabled"], button(failed).props.children], [false, "accion.reintentar"]);
  button(failed).props.onClick();
  assert.deepEqual([times, shared.length], [1, 2]);
});

test("lo que se comparte no lleva el QR ni el enlace de la credencial", () => {
  for (const name of ["story.ts", "film.ts", "useStory.ts"]) {
    const code = readFileSync(new URL(`../src/components/pass/glow/${name}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.doesNotMatch(code, /\bqr\b|QrCode|useQr|accessKey|location\.(?:href|search|pathname)/i, name);
  }
});
