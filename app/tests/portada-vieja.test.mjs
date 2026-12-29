// La portada en un navegador viejo: se lee, se cambia de idioma, los enlaces andan y las hojas se abren. Se sirve tal cual está escrita
// (scripts/copiar-sitio.mjs), así que nadie la adapta: lo que uno no conoce, o tiene respaldo, o se queda sin ese adorno y nada más.
//
// Acá se saca una capacidad por vez. La página entera, con todo lo que le falta a cada uno, se miró en un Chrome al que se le sacó lo
// mismo: un Android 5 (Chrome 95) y los iPhone que quedaron en iOS 15, 14, 13 y 12.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const read = (name) => readFileSync(new URL(`../../site/${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
/** Sin los comentarios, que hablan de lo que no se usa. */
const code = (name) => read(name).replace(/\/\*[\s\S]*?\*\/|(?<![:"'])\/\/.*/g, "");

// ---------- Una página de mentira para rumbo.js ----------

const camel = (name) => name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());

/** Un elemento con lo justo: clases, datos, atributos, y encontrarse con los selectores que usa el guion. */
class Element extends EventTarget {
  constructor({ id = "", classes = [], attributes = {}, parent = null } = {}) {
    super();
    Object.assign(this, { id, parent, attributes: { ...attributes }, dataset: {}, focused: 0, hidden: false });
    const names = new Set(classes);
    this.classList = {
      add: (name) => names.add(name), remove: (name) => names.delete(name), contains: (name) => names.has(name),
      toggle: (name, on = !names.has(name)) => (on ? names.add(name) : names.delete(name), on),
    };
    for (const [name, value] of Object.entries(attributes)) if (name.startsWith("data-")) this.dataset[camel(name.slice(5))] = value;
  }
  getAttribute(name) { return this.attributes[name] ?? null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  matches(selector) {
    if (selector.includes("popover-open")) throw new SyntaxError(`no conoce ${selector}`);
    const [, id, name, attribute] = /^(?:#([\w-]+)|\.([\w-]+)|\[([\w-]+)\])$/.exec(selector) ?? assert.fail(selector);
    return id ? this.id === id : name ? this.classList.contains(name) : attribute in this.attributes;
  }
  closest(selector) { return this.matches(selector) ? this : (this.parent?.closest(selector) ?? null); }
  querySelector(selector) { return this.children?.find((child) => child.matches(selector)) ?? null; }
  focus() { this.focused++; this.page.activeElement = this; }
  append(...items) { this.taken = [...(this.taken ?? []), ...items]; }
}

/** La página con una hoja y el botón que la abre. `popover`: si el navegador sabe. `listens`: con qué avisa matchMedia. */
function open({ hash = "", popover = false, listens = "addEventListener", lang = "es" } = {}) {
  const document = Object.assign(new EventTarget(), { cookie: "", activeElement: null });
  const make = (options) => Object.assign(new Element(options), { page: document });
  const html = Object.assign(make({}), { lang, ...(popover && { showPopover() {} }) });
  const closer = make({ classes: ["cerrar"], attributes: { popovertarget: "stellar" } });
  const sheet = Object.assign(make({ id: "stellar", classes: ["hoja"] }), { children: [closer], shown: 0 });
  closer.parent = sheet;
  if (popover) {
    sheet.showPopover = () => sheet.shown++;
    const { matches } = sheet;
    sheet.matches = (selector) => (selector === ":popover-open" ? sheet.shown > 0 : matches.call(sheet, selector));
  }
  const opener = make({ attributes: { popovertarget: "stellar" } });
  const toggle = make({ id: "idioma" });
  const link = make({ attributes: { href: "/e/muestra", "data-href-en": "/e/sample" } });
  const pause = make({ classes: ["isla-pausa"] });
  const all = [sheet, closer, opener, toggle, link, pause];
  Object.assign(document, {
    documentElement: html, body: make({}), title: "",
    getElementById: (id) => all.find((element) => element.id === id) ?? null,
    querySelectorAll: (selector) => selector.split(", ").flatMap((one) => all.filter((element) => element.matches(one))),
    querySelector: (selector) => (/^\.[\w-]+$/.test(selector) ? (all.find((element) => element.matches(selector)) ?? (selector === ".abierta" ? null : make({}))) : make({})),
  });
  const heard = [];
  const window = new EventTarget();
  const media = { matches: false, addEventListener: undefined, addListener: undefined, [listens]: (...args) => heard.push(args.at(-1)) };
  vm.runInNewContext(read("rumbo.js"), {
    document, location: { hash }, localStorage: { setItem() {} }, matchMedia: () => media, CustomEvent, console,
    addEventListener: window.addEventListener.bind(window), IntersectionObserver: class { observe() {} },
  });
  const tap = (target) => window.dispatchEvent(Object.defineProperty(new Event("click"), "target", { value: target }));
  const press = (key) => window.dispatchEvent(Object.assign(new Event("keydown"), { key }));
  return { document, html, sheet, closer, opener, toggle, link, pause, media, heard, tap, press, isOpen: () => sheet.classList.contains("abierta") };
}

test("sin hojas emergentes, cada botón abre la suya, y se cierra con la cruz, con Escape o tocando afuera", () => {
  const { document, html, sheet, closer, opener, link, tap, press, isOpen } = open();
  assert.ok(html.classList.contains("sin-popover"));
  assert.deepEqual(document.body.taken, [sheet], "afuera de su escena, que recorta lo que tiene adentro");
  tap(link);
  assert.deepEqual([isOpen(), document.activeElement], [false, null], "un toque cualquiera no hace nada");
  for (const close of [() => tap(closer), () => press("Escape"), () => tap(link)]) {
    tap(opener);
    assert.deepEqual([isOpen(), document.activeElement], [true, closer], "el foco entra en la hoja");
    tap(sheet);
    assert.equal(isOpen(), true, "tocarla no la cierra");
    close();
    assert.deepEqual([isOpen(), document.activeElement], [false, opener], "y vuelve a quien la abrió");
  }
  const { focused } = opener;
  tap(link);
  press("Escape");
  assert.equal(opener.focused, focused, "sin nada abierto, el foco no se mueve");
});

test("un enlace a una hoja la abre, sepa o no el navegador de hojas emergentes, y uno a otra parte no toca nada", () => {
  assert.equal(open({ hash: "#stellar" }).isOpen(), true);
  const modern = open({ hash: "#stellar", popover: true });
  assert.deepEqual([modern.sheet.shown, modern.isOpen(), modern.html.classList.contains("sin-popover")], [1, false, false]);
  modern.tap(modern.opener);
  assert.equal(modern.isOpen(), false, "donde el navegador sabe, de abrirla y cerrarla se ocupa él");
  for (const hash of ["", "#", "#isla", "#no-existe"]) assert.equal(open({ hash }).isOpen(), false, hash);
});

test("la pausa escucha si se pide menos movimiento, con la forma nueva de avisar y con la de un Safari viejo", () => {
  for (const listens of ["addEventListener", "addListener"]) {
    const { pause, media, heard } = open({ listens });
    assert.deepEqual([pause.hidden, heard.length], [false, 1], listens);
    media.matches = true;
    heard[0]();
    assert.equal(pause.hidden, true, listens);
  }
});

test("se cambia de idioma y vuelve: los enlaces y los nombres van con él", () => {
  const { html, toggle, link } = open();
  toggle.dispatchEvent(new Event("click", { cancelable: true }));
  assert.deepEqual([html.lang, link.getAttribute("href")], ["en", "/e/sample"]);
  toggle.dispatchEvent(new Event("click", { cancelable: true }));
  assert.deepEqual([html.lang, link.getAttribute("href")], ["es", "/e/muestra"]);
});

test("lo que hace andar la página está escrito para un navegador de 2018, y ningún guion usa lo que uno de 2021 no trae", () => {
  // Una sola de estas formas, y el guion entero no corre: no es que falte un adorno
  const inline = read("index.html").split("<script>")[1].split("</script>")[0].replace(/\/\/.*/g, "");
  for (const text of [code("rumbo.js"), inline]) assert.doesNotMatch(text, /\?\?|\?\.(?!\d)|\.replaceAll\(|\.at\(/);
  for (const name of ["rumbo.js", "isla.js", "viaje.js"]) assert.doesNotMatch(code(name), /\.at\(|submitter|\?\?=|:is\(/, name);
  // Un selector que no se conoce es un error, y no un "no": se pregunta con cuidado
  for (const line of code("isla.js").split("\n").filter((each) => each.includes(":focus-visible"))) assert.match(line, /^\s*try \{/);
});

test("un navegador de antes de 2020 se queda con la isla y las escenas como terminan: los guiones que las mueven no empiezan", () => {
  const nothing = () => assert.fail("tocó la página");
  for (const name of ["isla.js", "viaje.js"]) vm.runInNewContext(read(name), { document: { documentElement: {}, body: {}, getElementById: nothing, querySelector: nothing }, matchMedia: nothing });
  assert.match(read("index.html"), /if \("replaceChildren" in html\) html\.classList\.add\("js"\);/, "y la hoja de estilos no esconde nada");
});

/** Las reglas de primer nivel: su selector, o su condición, y lo de adentro. */
function* rules(css, inside = "") {
  for (let at = 0, start; (start = css.indexOf("{", at)) >= 0; ) {
    let end = start + 1;
    for (let depth = 1; depth > 0; end++) depth += { "{": 1, "}": -1 }[css[end]] ?? 0;
    const head = css.slice(at, start).replace(/^[\s\S]*;/, "").trim();
    const body = css.slice(start + 1, end - 1);
    if (/^@(?:media|supports)/.test(head)) yield* rules(body, `${inside} ${head}`);
    else yield { head, body, inside };
    at = end;
  }
}

test("las medidas que uno viejo no conoce tienen su respaldo: sin ellas la portada entera quedaba en nada", () => {
  const css = code("viaje.css");
  assert.match(css, /--vh: 1vh;/);
  for (const { head, body, inside } of rules(css)) {
    if (/\d(?:[sdl]vh)\b/.test(body)) assert.match(inside, /@supports \(height: 1svh\)/, head);
    for (const [declaration, name] of body.matchAll(/([\w-]+):[^;{}]*\dcq[wh]\b[^;{}]*/g)) {
      const hasFallback = inside.includes("@supports (height: 1cqh)") || new RegExp(`(?:^|[;{\\s])${name}:(?![^;]*cq[wh])[^;]+;[^{}]*${name}:`).test(body) || (name === "font-size" && /font:/.test(body));
      assert.ok(hasFallback, `${head}: ${declaration}`);
    }
  }
  // Los topes, con min() y max(): clamp() llegó dos años después
  assert.doesNotMatch(css, /clamp\(/);
  // Y la hoja que espera corrida hacia abajo, solo donde el navegador la sabe traer
  for (const { head, body, inside } of rules(css)) if (head === ".hoja" && body.includes("translateY(105%)")) assert.match(inside, /@supports selector\(:popover-open\)/);
});
