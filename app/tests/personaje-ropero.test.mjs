// El ropero (components/pass/wardrobe): se elige mirando y casi sin leer, cada toque cambia una cosa, se guarda recién con el botón, y si algo
// falla no se pierde lo que se armó. Y la puerta: la figura grande en su escena, que se toca para vestirla, y que vuelve con lo que se puso.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { afterEach, beforeEach, test } from "node:test";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
import { createElement } from "react";
import { componente, nodes } from "./lib/componente.mjs";
import { aLaVista, dibujar, palabras } from "./lib/dibujar.mjs";
import { styleSheet } from "./lib/hoja-de-estilos.mjs";

register("./lib/alias.mjs", import.meta.url);
const { makeT } = await import("../src/i18n/index.ts");
const { HEADS, OUTFITS, SKINS, decodeCharacter, encodeCharacter } = await import("../src/components/scene/person/character.ts");
const { characterOf } = await import("../src/components/scene/person/look.ts");
const { finishOf } = await import("../src/components/pass/glow/finish.ts");
const { Wardrobe } = await import("../src/components/pass/wardrobe/Wardrobe.tsx");
const { HeroStage } = await import("../src/components/pass/wardrobe/HeroStage.tsx");
const { GlowPerson } = await import("../src/components/pass/glow/GlowPerson.tsx");

const LOOK = { theme: "orbit", accent: "orange", emblem: "code", logoUrl: null };
const PROPS = { name: "Beto Mejía", code: null, look: LOOK, hour: 18, finish: "black", onSave: async () => {}, onLeave() {} };

/** Lo que recuerda el celular. */
const kept = new Map();
beforeEach(() => {
  kept.clear();
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
});
const real = { fetch: globalThis.fetch, document: globalThis.document };
afterEach(() => Object.assign(globalThis, real));

// ---------- Lo que se ve ----------

for (const lang of ["es", "en"]) {
  test(`se lee casi nada, y todo lo que se elige tiene su nombre para quien no lo ve (${lang})`, () => {
    const html = dibujar(Wardrobe, PROPS, lang);
    assert.ok(palabras(html) <= 15, aLaVista(html).join(" | "));
    assert.doesNotMatch(html, /personaje\.|pase\./, "falta un texto");
    const groups = Map.groupBy([...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map(([input]) => [/name="([^"]+)"/.exec(input)[1], /aria-label="([^"]+)"/.exec(input)[1]]), ([group]) => group);
    const counts = Object.fromEntries([...groups].map(([group, options]) => [group, options.length]));
    assert.deepEqual(counts, { "ropero-figura": 3, "ropero-acabado": 3, "ropero-cabeza": HEADS.length, "ropero-ropa": OUTFITS.length, "ropero-piel": SKINS.length });
    for (const [group, options] of groups) assert.equal(new Set(options.map(([, name]) => name)).size, options.length, `${group}: dos se llaman igual`);
    assert.equal(html.match(/ checked=""/g).length, groups.size, "una elegida en cada tira");
    const buttons = [...html.matchAll(/<button[^>]*>(?:(?!<\/button>).)*<\/button>/gs)].map(([button]) => /aria-label="([^"]+)"/.exec(button)?.[1] ?? aLaVista(button).join(" "));
    assert.equal(buttons.length, 11, buttons.join(", "));
    assert.ok(buttons.every((name) => name.trim()) && new Set(buttons).size === buttons.length, buttons.join(", "));
  });
}

test("el pulgar alcanza todo: cada cosa que se toca mide 44 o más de lado en un celular chico", () => {
  const { styleOf } = styleSheet("components/pass/wardrobe/wardrobe.css", "components/scene/dice.css", "components/pass/glow/finish-picker.css");
  for (const screen of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
    for (const selector of [".rail-samples .rail-one", ".rail-figures .rail-one", ".rail-detail", ".wardrobe-round", ".dice", ".glow-finish"]) {
      const { width, height } = styleOf([selector], screen);
      for (const side of [width, height]) assert.ok(parseFloat(side) >= 44, `${selector}: ${side}`);
    }
    // Las pieles van pegadas, una al lado de la otra: el dedo tiene 40 por 48
    const { width, height } = styleOf([".rail-skins .rail-one"], screen);
    assert.ok(parseFloat(width) >= 40 && parseFloat(height) >= 48);
  }
});

test("anteojos, flor, aros y pestañas están a la vista en el celular más angosto: lo que se desliza son las pieles", () => {
  const { styleOf } = styleSheet("components/pass/wardrobe/wardrobe.css");
  const html = dibujar(Wardrobe, PROPS);
  const details = /<div role="group" class="rail-details".*?<\/div>/s.exec(html)[0];
  assert.equal(details.match(/<button/g).length, 4);
  for (const width of [320, 360, 390]) {
    const screen = { width, height: 640 };
    const { flex, gap, "padding-right": air } = styleOf([".rail-details"], screen);
    const button = parseFloat(styleOf([".rail-detail", ".rail-details .rail-detail"], screen).width);
    assert.ok(flex === "none" && button >= 44);
    const room = width - 8 - 4 * button - 3 * parseFloat(gap) - parseFloat(air) - 2;
    assert.ok(room >= 2.5 * 40, `${width}: a las pieles les quedan ${room}, y se tiene que ver que siguen`);
    assert.match(styleOf([".rail-samples", ".rail-skins"], screen).overflow, /^auto/);
  }
});

test("un nombre largo va en dos renglones enteros: se corta adentro de su papel, y no deja asomar medio renglón", () => {
  const { styleOf } = styleSheet("components/pass/wardrobe/wardrobe.css");
  const screen = { width: 390, height: 844 };
  assert.match(dibujar(Wardrobe, { ...PROPS, name: "María Fernanda Guadalupe Rojas Villavicencio" }), /<p class="wardrobe-name" data-dato="true"><span>María[^<]*<\/span><\/p>/);
  const [paper, text] = [".wardrobe-name", ".wardrobe-name span"].map((selector) => styleOf([selector], screen));
  assert.deepEqual([paper.overflow, text.overflow, text["-webkit-line-clamp"], text.padding], [undefined, "hidden", "2", undefined]);
  assert.ok(!dibujar(Wardrobe, { ...PROPS, name: "" }).includes("wardrobe-name"));
});

test("nada de lo que rodea a la figura se queda con el dedo: su luz se sale de la escena y pasa por encima de las tiras", () => {
  const { styleOf } = styleSheet("components/pass/wardrobe/hero-stage.css");
  const { props } = HeroStage({ name: "Beto Mejía", finish: "black" });
  const drawn = props.children.flat().filter(Boolean).map((part) => (typeof part.type === "function" ? part.type(part.props) : part).props.className);
  assert.ok(drawn.length >= 5, drawn.join(", "));
  for (const name of drawn) assert.equal(styleOf([`.${name}`], { width: 390, height: 844 })["pointer-events"], "none", name);
});

test("cuál está puesta se ve también en un celular viejo, donde el navegador no entiende :has() ni color-mix()", () => {
  const css = readFileSync(new URL("../src/components/pass/wardrobe/wardrobe.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /:has\(/);
  for (const rail of ["samples", "figures", "skins"]) {
    const marks = [...css.matchAll(new RegExp(`\\.rail-${rail} :checked[^{]*\\{[^}]*box-shadow:([^;]+);`, "g"))].map(([, mark]) => mark);
    assert.ok(marks.length === 1 && marks[0].includes("var(--ray)") && !marks[0].includes("color-mix"), rail);
  }
});

// ---------- Tocar, y guardar ----------

function open(props = {}, lang = "es") {
  const t = makeT(lang);
  const view = componente("components/pass/wardrobe/Wardrobe.tsx", {
    "@/i18n/client.tsx": { useT: () => t },
    "@/components/scene/BrowserTint.tsx": { BrowserTint: "BrowserTint" },
    "@/components/scene/camera.ts": { isStill: () => true, tick() {} },
  });
  const saved = [];
  let isBroken = false, leaves = 0;
  const all = { ...PROPS, onSave: async (code, finish) => { if (isBroken) throw new Error("sin señal"); saved.push([code, finish]); }, onLeave: () => leaves++, ...props };
  const draw = () => nodes(view.render("Wardrobe", all));
  const shown = () => decodeCharacter(draw().find(({ props: own }) => own && "seed" in own && "finish" in own).props.code);
  const button = (name) => draw().find(({ type, props: own }) => type === "button" && (own["aria-label"] === name || own.children === name));
  return {
    draw, saved, shown, button,
    leaves: () => leaves,
    breaks: (now) => (isBroken = now),
    press: (name) => button(name).props.onClick(),
    /** La cruz es el botón de un formulario de ventana, como en las demás: la cierra la cámara, no el navegador. */
    cross() {
      const form = draw().find(({ type, props: own }) => type === "form" && own.method === "dialog");
      assert.ok(nodes(form).some(({ type, props: own }) => type === "button" && own["aria-label"] === "Cerrar"));
      let isHeld = false;
      form.props.onSubmit({ preventDefault: () => (isHeld = true) });
      assert.ok(isHeld);
    },
    pick: (name) => draw().find(({ type, props: own }) => type === "input" && own["aria-label"] === name).props.onChange(),
  };
}
const changed = (before, after) => Object.keys(before).filter((piece) => before[piece] !== after[piece]).sort();

test("cada toque cambia una sola cosa de la figura, y nada se guarda hasta tocar el botón", async () => {
  const { shown, press, pick, saved } = open();
  assert.deepEqual(shown(), characterOf("Beto Mejía"));
  const touches = [
    [() => press("Anteojos"), ["glasses"]],
    [() => pick("Capa"), ["figure"]],
    [() => pick("Pelo largo"), ["head"]],
    [() => press("Cambiar el color. Ahora: negro"), ["hair"]],
    [() => pick("Fucsia y violeta"), ["outfit", "vivid"]],
    [() => press("Pollera"), ["skirt"]],
    [() => pick("Tono 2 de 7, del más claro al más oscuro"), ["skin"]],
    [() => press("Pestañas y labios"), ["lashes"]],
    [() => press("Flor"), ["flower"]],
    [() => press("Aros"), ["hoops"]],
    [() => pick("De cromo"), ["finish"]],
    [() => press("Silla de ruedas"), ["wheelchair"]],
  ];
  for (const [touch, pieces] of touches) {
    const before = shown();
    touch();
    assert.deepEqual(changed(before, shown()), pieces, String(touch));
  }
  assert.deepEqual(saved, []);
  await press("Guardar");
  assert.deepEqual(saved, [[encodeCharacter(shown()), "chrome"]]);
});

test("sin tocar a la persona no se guarda ninguna, aunque haya cambiado el acabado; y se puede volver a la de su nombre", async () => {
  const fresh = open();
  assert.equal(fresh.button("Volver al de mi nombre").props.disabled, true, "ya es la de su nombre");
  fresh.pick("Del color del evento");
  await fresh.press("Guardar");
  assert.deepEqual(fresh.saved, [[null, "color"]]);

  const own = encodeCharacter({ ...characterOf("Beto Mejía"), figure: 1, glasses: true });
  const again = open({ code: own });
  assert.equal(again.button("Anteojos").props["aria-pressed"], true);
  again.press("Volver al de mi nombre");
  assert.deepEqual(again.shown(), characterOf("Beto Mejía"));
  await again.press("Guardar");
  assert.deepEqual(again.saved, [[null, "black"]]);
});

test("la flecha vuelve de a un paso, también del dado y del acabado; cuando no queda ninguno, al de su nombre, y de ahí también se vuelve", async () => {
  const own = encodeCharacter({ ...characterOf("Beto Mejía"), figure: 1, head: 5, finish: 0 });
  const room = open({ code: own });
  const states = [room.shown()];
  for (const touch of [() => room.pick("Pelo largo"), () => room.press("Tirar el dado"), () => room.pick("De cromo"), () => room.press("Anteojos")]) {
    touch();
    states.push(room.shown());
  }
  for (const before of states.slice(0, -1).reverse()) {
    room.press("Deshacer");
    assert.deepEqual(room.shown(), before);
  }
  assert.equal(encodeCharacter(room.shown()), own);
  assert.equal(room.button("Deshacer"), undefined, "ya no queda ninguno");
  room.press("Volver al de mi nombre");
  assert.deepEqual(room.shown(), characterOf("Beto Mejía"));
  room.press("Deshacer");
  assert.equal(encodeCharacter(room.shown()), own);
  await room.press("Guardar");
  assert.deepEqual(room.saved, [[own, "black"]]);
});

test("si no se pudo guardar se dice, y lo que armó sigue ahí para probar de nuevo", async () => {
  const room = open();
  room.pick("Capa");
  room.breaks(true);
  await room.press("Guardar");
  const alert = () => room.draw().find(({ props }) => props?.role === "alert");
  assert.equal(alert().props.children, "No se guardó. Probá de nuevo.");
  assert.equal(room.shown().figure, 1);
  room.press("Anteojos");
  assert.equal(alert(), undefined, "al seguir tocando, el aviso se va");
  room.breaks(false);
  await room.press("Guardar");
  assert.equal(decodeCharacter(room.saved[0][0]).figure, 1);
});

test("al guardar, la persona queda sola un momento en el medio: mientras tanto se guarda, y con un toque no hay que esperar", async () => {
  const t = makeT("es");
  const given = [];
  const view = componente("components/pass/wardrobe/Wardrobe.tsx", {
    "@/i18n/client.tsx": { useT: () => t },
    "@/components/scene/BrowserTint.tsx": { BrowserTint: "BrowserTint" },
    "@/components/scene/camera.ts": { isStill: () => false, tick() {} },
  });
  const draw = () => nodes(view.render("Wardrobe", { ...PROPS, onSave: (code, finish, seen) => (given.push(seen), new Promise(() => {})) }));
  // La escena ocupa de 0 a 480 en una pantalla de 844: baja 182 y queda en el medio
  const room = Object.assign(new EventTarget(), { hasAttribute: () => true, querySelector: () => ({ focus() {}, getBoundingClientRect: () => ({ top: 0, height: 480 }) }), style: { setProperty: (name, value) => (room[name] = value) } });
  globalThis.innerHeight = 844;
  const dialog = () => draw().find(({ type }) => type === "dialog");
  dialog().props.ref.current = room;
  assert.equal(dialog().props["data-alone"], undefined);
  void draw().find(({ type, props }) => type === "button" && props.children === "Guardar").props.onClick();
  assert.equal(dialog().props["data-alone"], true);
  assert.equal(room["--to-middle"], "182px");
  let isSeen = false;
  void given[0].then(() => (isSeen = true));
  await new Promise((done) => setImmediate(done));
  assert.equal(isSeen, false);
  assert.ok(view.timers.some(({ ms }) => ms > 500 && ms <= 1000));
  room.dispatchEvent(new Event("pointerdown"));
  await new Promise((done) => setImmediate(done));
  assert.equal(isSeen, true);
  delete globalThis.innerHeight;
});
test("mientras se guarda no se cierra ni se manda dos veces", async () => {
  let finish;
  const calls = [];
  const room = open({ onSave: (code) => (calls.push(code), new Promise((done) => (finish = done))) });
  room.press("Anteojos");
  const saving = room.press("Guardar");
  room.press("Guardando…");
  room.cross();
  assert.deepEqual([calls.length, room.leaves()], [1, 0]);
  finish();
  await saving;
  const other = open();
  other.cross();
  assert.equal(other.leaves(), 1);
});

test("el dado da otra persona, deja la silla y el acabado como estaban, y dice quién salió a quien no lo ve", () => {
  const room = open({ finish: "chrome" });
  room.press("Silla de ruedas");
  for (let i = 0; i < 20; i++) {
    const before = room.shown();
    room.press("Tirar el dado");
    const after = room.shown();
    assert.ok(after.figure !== before.figure && after.outfit !== before.outfit);
    assert.deepEqual([after.wheelchair, after.finish], [true, 2]);
  }
  const { head, figure } = room.shown();
  const t = makeT("es");
  assert.equal(room.draw().find(({ props }) => props?.role === "status").props.children, `${t(`personaje.cabeza.${head}`)}. ${t(`personaje.figura.${figure}`)}.`);
});

test("con pañuelo no hay dónde poner la flor ni los aros, y sentada no hay pollera: esos botones esperan", () => {
  const room = open();
  room.pick("Pañuelo");
  room.press("Silla de ruedas");
  assert.deepEqual(["Flor", "Aros", "Pollera", "Anteojos"].map((name) => room.button(name).props.disabled), [true, true, true, false]);
  room.pick("Rulos");
  assert.equal(room.button("Flor").props.disabled, false);
});

// ---------- Dónde queda ----------

const { saveCharacter, deviceCharacter, startFinish } = await import("../src/components/pass/wardrobe/saving.ts");
const PASS = { passId: "ABCDEFGH", accessKey: "clave" };
const [ONE, OTHER] = ["2644010302", "20530a0001"];
const name = "Beto Mejía";
/** Lo que queda en el celular cuando alguien que se llama así arma ese personaje. */
const keptBy = (name, code) => `${code} ${encodeCharacter(characterOf(name))}`;

test("en la credencial va con su clave, y este celular lo recuerda para proponerlo en otra; en la cuenta va sin nada, y no se recuerda", async () => {
  const sent = [];
  globalThis.fetch = async (url, { body }) => (sent.push([url, JSON.parse(body)]), { ok: true });
  await saveCharacter({ name, next: ONE, saved: null, finish: "chrome", pass: PASS });
  assert.deepEqual([deviceCharacter(name), startFinish(OTHER)], [ONE, "chrome"], "el acabado del celular manda sobre el del código");
  assert.doesNotMatch([...kept].flat().join(" "), /beto|mej/i, "cómo se llama no queda en ningún lado");
  await saveCharacter({ name, next: OTHER, saved: null, finish: "color" });
  assert.equal(deviceCharacter(name), ONE);
  await saveCharacter({ name, next: null, saved: ONE, finish: "color", pass: PASS });
  assert.equal(deviceCharacter(name), null);
  assert.deepEqual(sent, [
    ["/api/personaje", { passId: "ABCDEFGH", key: "clave", code: ONE }],
    ["/api/personaje", { code: OTHER }],
    ["/api/personaje", { passId: "ABCDEFGH", key: "clave", code: null }],
  ]);
});

test("si solo cambió el acabado no se le pide nada al servidor, y si el servidor dice que no, no se recuerda nada", async () => {
  let asked = 0;
  globalThis.fetch = async () => (asked++, { ok: false });
  await saveCharacter({ name, next: ONE, saved: ONE, finish: "color", pass: PASS });
  assert.deepEqual([asked, startFinish(null)], [0, "color"]);
  await assert.rejects(saveCharacter({ name, next: OTHER, saved: ONE, finish: "chrome", pass: PASS }));
  assert.deepEqual([asked, startFinish(null), deviceCharacter(name)], [1, "color", ONE]);
});

test("sin nada elegido en el celular, el acabado es el del personaje o la negra; y uno guardado de otra versión no se propone", () => {
  assert.deepEqual([startFinish(null), startFinish(OTHER), startFinish("roto")], ["black", "color", "black"]);
  for (const old of [keptBy(name, "16h132"), "16h132", ONE, ""]) {
    kept.set("rumbo.character", old);
    assert.equal(deviceCharacter(name), null, old);
  }
});

test("en un celular donde se vistió otra persona no se propone el suyo, y volver al de su nombre tampoco se lo borra", async () => {
  globalThis.fetch = async () => ({ ok: true });
  await saveCharacter({ name, next: ONE, saved: null, finish: "black", pass: PASS });
  assert.deepEqual(["Beto Mejía", "beto  mejia", "Ana Lucía Roca"].map(deviceCharacter), [ONE, ONE, null]);
  await saveCharacter({ name: "Ana Lucía Roca", next: null, saved: OTHER, finish: "black", pass: { ...PASS, passId: "HGFEDCBA" } });
  assert.equal(deviceCharacter(name), ONE);
});

// ---------- La puerta ----------

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

/** `props`: se puede cambiar en el medio, como cuando el servidor contesta otra cosa. */
function page({ saved = null, pass = PASS, name = "Beto Mejía" } = {}) {
  globalThis.document = { documentElement: { dataset: {} }, activeElement: null, querySelector: () => null };
  globalThis.HTMLElement ??= class {};
  const signal = { isLost: false };
  let refreshes = 0;
  const view = componente("components/pass/wardrobe/OwnCharacter.tsx", {
    "next/navigation": { useRouter: () => ({ refresh: () => refreshes++ }) },
    "react-dom": { flushSync: (change) => change() },
    "@/components/scene/camera.ts": { travel: async (change) => change() },
    "./Wardrobe.tsx": { get Wardrobe() { if (signal.isLost) throw new Error("sin señal"); return "Wardrobe"; } },
  });
  const props = { name, saved, pass, look: LOOK, children: "la escena" };
  const draw = () => (view.render("OwnCharacter", props), view.render("OwnCharacter", props));
  const own = () => draw().props.value;
  return {
    signal, own, props,
    refreshes: () => refreshes,
    room: () => nodes(draw().props.children).find(({ type }) => type === "Wardrobe")?.props,
    async open(from = { querySelector: () => null }) { own().open(from); await settle(); },
  };
}

/** La figura que dibuja este celular, o null si sigue la que trajo la página. */
const worn = (scene) => {
  const { figure } = scene.own();
  return figure && [figure.props.seed, figure.props.code, figure.props.finish];
};

test("se abre tocando a la persona, y al guardar vuelve a la escena con lo que se puso, sin esperar al servidor", async () => {
  globalThis.fetch = async () => ({ ok: true });
  const scene = page();
  assert.deepEqual([scene.own().code, scene.own().isOpen, worn(scene)], [null, false, null]);
  await scene.open();
  assert.equal(scene.own().isOpen, true);
  await scene.room().onSave(ONE, "chrome");
  const { code, isOpen } = scene.own();
  assert.deepEqual([code, isOpen, worn(scene), scene.refreshes()], [ONE, false, ["Beto Mejía", ONE, "chrome"], 1]);
  await scene.open();
  scene.room().onLeave();
  await settle();
  assert.deepEqual([scene.own().code, scene.own().isOpen], [ONE, false], "cerrar no cambia nada");
  // El servidor ya contesta con la nueva, y no hay nada que cambiar. Si después dice otra cosa, manda él
  scene.props.saved = ONE;
  assert.deepEqual(worn(scene), ["Beto Mejía", ONE, "chrome"]);
  scene.props.saved = OTHER;
  kept.clear();
  scene.own();
  await settle();
  assert.deepEqual([scene.own().code, worn(scene)], [OTHER, null]);
});

test("la figura de la escena lleva el acabado que eligió en este celular, que el servidor no conoce, y cambia con el de su credencial encendida", async () => {
  kept.set("rumbo.finish", "chrome");
  const pass = page();
  pass.own();
  await settle();
  assert.deepEqual([worn(pass), pass.own().code], [["Beto Mejía", null, "chrome"], null]);
  pass.own().paint("color");
  await settle();
  assert.deepEqual(worn(pass), ["Beto Mejía", null, "color"]);
  // En la cuenta vale el de su perfil, y ese ya vino dibujado
  const account = page({ saved: OTHER, pass: null });
  account.own();
  await settle();
  assert.equal(worn(account), null);
});

test("en una credencial sin personaje propone el último que esa persona armó en este celular; en la cuenta, no, y en la de otra tampoco", async () => {
  kept.set("rumbo.character", keptBy("Beto Mejía", OTHER));
  const pass = page();
  await pass.open();
  assert.equal(pass.room().code, OTHER);
  assert.equal(pass.own().code, null, "proponerlo no lo pone");
  const account = page({ pass: null });
  await account.open();
  assert.equal(account.room().code, null);
  const own = page({ saved: ONE });
  await own.open();
  assert.equal(own.room().code, ONE);
  const friend = page({ name: "Ana Lucía Roca" });
  await friend.open();
  assert.equal(friend.room().code, null, "a Ana la abre Ana");
});

test("en la cuenta el acabado viaja con la persona, porque su perfil lo muestra; en una credencial alcanza con que lo recuerde el celular", async () => {
  const sent = [];
  globalThis.fetch = async (_, { body }) => (sent.push(JSON.parse(body)), { ok: true });
  const pass = page();
  await pass.open();
  await pass.room().onSave(null, "chrome");
  assert.deepEqual([sent, pass.own().code, startFinish(null)], [[], null, "chrome"]);

  const account = page({ pass: null });
  await account.open();
  assert.equal(account.room().finish, "chrome", "propone el que eligió en este celular");
  await account.room().onSave(null, "chrome");
  const { code } = account.own();
  assert.deepEqual([sent, finishOf(code)], [[{ code }], "chrome"]);
  assert.deepEqual(decodeCharacter(code), characterOf("Beto Mejía", 2), "sigue siendo la de su nombre");

  // Se abre con el que ven los demás, aunque después haya elegido otro en este celular
  kept.set("rumbo.finish", "color");
  await account.open();
  assert.equal(account.room().finish, "chrome");
  const plain = page({ pass: null });
  await plain.open();
  await plain.room().onSave(null, "black");
  assert.deepEqual([sent.length, plain.own().code], [1, null], "con la negra, que es la de todos, no hay nada que guardar");
});

test("al guardar, la página vuelve adonde está la persona, aunque el ropero se haya abierto desde el botón de más abajo; al cerrar sin guardar, no se mueve", async (t) => {
  globalThis.fetch = async () => ({ ok: true });
  globalThis.innerHeight = 800;
  t.after(() => delete globalThis.innerHeight);
  /** Quedó arriba de todo, fuera de la vista. */
  let top = -600;
  const drawing = { getBoundingClientRect: () => ({ x: 0, y: top, top, bottom: top + 200, width: 100, height: 200 }), scrollIntoView: () => void (top = 300) };
  const scene = page({ pass: null });
  await scene.open({ querySelector: () => drawing });
  scene.room().onLeave();
  await settle();
  assert.equal(top, -600);
  await scene.open({ querySelector: () => drawing });
  await scene.room().onSave(ONE, "black");
  assert.equal(top, 300);
});

test("en Mi cuenta también está parada en la tapa quien solo arma eventos: si no, guardar parecía no hacer nada", async () => {
  const { OrganizerAlbum } = await import("../src/components/album/OrganizerAlbum.tsx");
  const { CoverPerson } = await import("../src/components/album/CoverPerson.tsx");
  const event = { id: "e", slug: "e", name: "Encuentro", published: true, timezone: "UTC", startsAt: "2026-12-01T13:00:00Z", endsAt: "2026-12-01T22:00:00Z", createdAt: "2026-11-01T00:00:00Z" };
  const events = [{ event, coorganizes: false }];
  const account = componente("app/cuenta/page.tsx", {
    "next/navigation": { redirect() { throw Error("redirect"); } },
    "@/i18n/server.ts": { getT: async () => makeT("es"), getLang: async () => "es" },
    "@/server/repo.ts": { getRepo: () => ({}) },
    "@/server/accounts.ts": { pollarPublishableKey: () => null },
    "@/server/organizador.ts": { organizerFromCookies: async () => ({ id: "o", name: "Beto Mejía" }) },
    "@/server/cuenta.ts": { myCredentials: async () => ({ person: { kind: "no_email" }, credentials: [] }), myEvents: async () => events, shownAs: async () => ({ name: "Beto Mejía", character: ONE }) },
    "@/server/evento/tapa.ts": { eventIslands: async () => new Map() },
    "@/server/presencia/muestra.ts": { samplePath: async () => "/eventos" },
    "@/components/album/OrganizerAlbum.tsx": { OrganizerAlbum: "OrganizerAlbum" },
    "@/components/album/CoverPerson.tsx": { CoverPerson: "CoverPerson" },
    "@/components/pass/wardrobe/OwnCharacter.tsx": { OwnCharacter: "OwnCharacter" },
    "@/components/pass/wardrobe/OwnPerson.tsx": { DressButton: "DressButton" },
  });
  const { stamp } = nodes(await account.render("default")).find(({ type }) => type === "OrganizerAlbum").props;
  assert.deepEqual([stamp.type, stamp.props], ["CoverPerson", { name: "Beto Mejía", character: ONE }]);
  const me = dibujar(CoverPerson, stamp.props);
  assert.match(me, /own-person cover-person/);
  const lang = "es", t = makeT(lang);
  for (const own of [events, []]) {
    const props = { t, lang, now: Date.parse("2026-12-29T00:00Z"), events: own, islands: new Map(), account: null, stamp: createElement(CoverPerson, stamp.props) };
    const routed = createElement(AppRouterContext, { value: {} }, createElement(OrganizerAlbum, props));
    assert.ok(dibujar(SearchParamsContext, { value: new URLSearchParams(), children: routed }).includes(me), `${own.length} eventos`);
  }
});

test("sin señal el ropero no se baja y la credencial sigue entera; cuando vuelve, se abre", async () => {
  const scene = page();
  scene.signal.isLost = true;
  await scene.open();
  assert.equal(scene.own().isOpen, false);
  scene.signal.isLost = false;
  await scene.open();
  assert.equal(scene.own().isOpen, true);
});

test("en la copia guardada, sin conexión, es la misma figura y no se la toca", async () => {
  const { OwnPerson } = await import("../src/components/pass/wardrobe/OwnPerson.tsx");
  const props = { seed: "Beto Mejía", code: ONE, finish: "chrome" };
  const html = dibujar(OwnPerson, { figure: createElement(GlowPerson, props), glow: 2 });
  assert.ok(html.includes(dibujar(GlowPerson, props)) && !html.includes("<button"));
});

test("el sombrero que se elige es el que queda en todos lados: de palma, y el color va en la cinta", async () => {
  const { Person } = await import("../src/components/scene/Person.tsx");
  const { recolored, wear } = await import("../src/components/scene/person/character.ts");
  const { PALM } = await import("../src/components/scene/person/look.ts");
  const { chosenLook, randomLook } = await import("../src/world/engine/crowd/wardrobe.ts");
  const crown = /d="M80 58C76 22 92 6 120 6S164 22 160 58Z" fill="([^"]+)"/, ribbon = /d="M79 42C100 50 140 50 161 42L160 58C140 64 100 64 80 58Z" fill="([^"]+)"/;
  let now = { ...characterOf("Beto Mejía"), head: HEADS.findIndex(([hair]) => hair === "hat"), cloth: 0 };
  const seen = new Map();
  for (; !seen.has(now.cloth); now = recolored(now)) {
    const code = encodeCharacter(now);
    const small = dibujar(Person, { seed: "", code });
    seen.set(now.cloth, [crown.exec(small)[1], ribbon.exec(small)[1]]);
    const [straw, band] = seen.get(now.cloth);
    const { hairColor } = wear(now);
    // El dorado es dorado entero. Los demás se ven como en la figura grande
    if (hairColor === "#F5C451") assert.equal(straw, hairColor);
    else {
      assert.deepEqual([straw, band], [PALM, hairColor]);
      assert.ok(dibujar(GlowPerson, { seed: "", code, finish: "black" }).includes(`fill="${PALM}"`));
    }
    assert.equal(chosenLook(randomLook(), code).hairColor, straw, "y en la pared");
  }
  assert.equal(seen.size, 5);
});

test("la ropa negra y dorada tiene el forro de oro en las tres figuras y con los tres acabados, como en su muestra", async () => {
  const { GOLDEN } = await import("../src/components/scene/person/hero/kit.tsx");
  const drawn = (own, finish) => dibujar(GlowPerson, { seed: "", code: encodeCharacter({ ...characterOf("Beto Mejía"), vivid: true, ...own }), finish });
  for (const figure of [0, 1, 2]) for (const finish of ["black", "color", "chrome"]) for (const wheelchair of [false, true]) {
    const [black, purple] = [10, 8].map((outfit) => drawn({ figure, wheelchair, outfit }, finish));
    assert.ok(black.includes(`fill="${GOLDEN.mid}"`), `figura ${figure}, ${finish}`);
    // En la negra ese oro ya es el forro de siempre del abrigo: con otra ropa elegida, no
    assert.ok(!purple.includes(`fill="${GOLDEN.mid}"`));
  }
});

test("la figura grande viene dibujada con cada página: quien solo muestra su QR no baja sus trazos", () => {
  const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  for (const path of ["app/p/[passId]/page.tsx", "components/evento/CredencialGuardada.tsx"]) assert.match(read(path), /<Credencial [^\n]*figure=\{<GlowPerson /, path);
  assert.match(read("components/album/CoverPerson.tsx"), /figure=\{<GlowPerson /);
  // Lo que se baja con la credencial. El ropero y la credencial encendida, que la dibujan de nuevo, llegan aparte
  for (const path of ["evento/Credencial", "pass/PassScene", "pass/PassFinale", "pass/wardrobe/OwnCharacter", "pass/wardrobe/OwnPerson"]) {
    assert.doesNotMatch(read(`components/${path}.tsx`), /import (?!type )[^;]*(GlowPerson|Hero)\.tsx/, path);
  }
});

test("su resplandor crece con lo que hizo: el filo está siempre, y cada luz se suma cuando le toca", () => {
  const css = readFileSync(new URL("../src/components/pass/wardrobe/own-person.css", import.meta.url), "utf8");
  const html = dibujar(GlowPerson, { seed: "Beto Mejía", finish: "black" });
  const bands = [...html.matchAll(/data-band="(\d)"/g)].map(([, band]) => Number(band)).sort();
  assert.deepEqual(bands, [0, 1, 2, 3, 4]);
  for (const glow of bands) {
    const off = new RegExp(`data-glow="${glow}"\\] :is\\(([^)]*)\\)`).exec(css)?.[1] ?? "";
    assert.deepEqual([...off.matchAll(/\d/g)].map(Number), bands.filter((band) => band > glow), `con ${glow}`);
  }
});
