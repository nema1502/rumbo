// Las ventanas de la app donde el navegador no las conoce (un Safari de antes del 15.4): se abren igual, se cierran con su cruz y con
// Escape, y el foco vuelve a quien las abrió. Donde sí las conoce, se le deja todo a él (src/lib/open-dialog.ts).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const { openDialog } = await import("../src/lib/open-dialog.ts");

/** Una ventana, su cruz y el botón que la abrió. */
function page(t) {
  const heard = [];
  const same = (listener, isFirst) => (own) => own.listener === listener && own.isFirst === isFirst;
  const document = {
    activeElement: null,
    addEventListener: (_, listener, isFirst = false) => heard.push({ listener, isFirst }),
    removeEventListener: (_, listener, isFirst = false) => heard.some(same(listener, isFirst)) && heard.splice(heard.findIndex(same(listener, isFirst)), 1),
  };
  /** Una tecla. El documento la ve al bajar; al subir ya no, porque la ventana la frena (Modal.tsx). Devuelve si le llega a lo de atrás. */
  const press = (key) => {
    let goesOn = true;
    for (const { listener } of heard.filter(({ isFirst }) => isFirst)) listener({ key, stopPropagation: () => (goesOn = false) });
    return goesOn;
  };
  const focusable = (attributes = {}) => {
    const element = Object.assign(new EventTarget(), { getAttribute: (name) => attributes[name] ?? null });
    element.focus = () => (document.activeElement = element);
    return element;
  };
  const [opener, cross] = [focusable(), focusable()];
  const attributes = new Map();
  const dialog = Object.assign(new EventTarget(), {
    hasAttribute: (name) => attributes.has(name),
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name),
    querySelector: () => cross,
  });
  let closed = 0;
  dialog.addEventListener("close", () => closed++);
  globalThis.document = document;
  t.after(() => delete globalThis.document);
  opener.focus();
  const submit = (method) => {
    const event = Object.defineProperty(new Event("submit", { cancelable: true }), "target", { value: focusable({ method }) });
    dialog.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { document, dialog, opener, cross, submit, press, heard, isOpen: () => attributes.has("open"), closed: () => closed };
}

test("donde el navegador no las conoce se abren igual, y se cierran con la cruz, con Escape o desde el código", (t) => {
  const { document, dialog, opener, cross, submit, isOpen, closed, press, heard } = page(t);
  let times = 0;
  // Con Escape se cierra la ventana y nada más: la ficha que quedó atrás no se entera
  for (const close of [() => submit("dialog"), () => assert.equal(press("Escape"), false), () => dialog.close()]) {
    openDialog(dialog);
    assert.deepEqual([isOpen(), document.activeElement === cross], [true, true], "el foco entra");
    openDialog(dialog);
    assert.equal(press("a"), true, "las demás teclas siguen de largo");
    assert.equal(submit("post"), false, "un formulario de adentro se manda como siempre");
    assert.equal(isOpen(), true);
    close();
    assert.deepEqual([isOpen(), closed(), document.activeElement === opener], [false, ++times, true], "y vuelve");
  }
  assert.equal(heard.length, 0, "cerrada, ya no escucha");
  dialog.close();
  assert.equal(press("Escape"), true);
  assert.equal(closed(), times, "cerrada, no avisa dos veces");
  openDialog(null);
});

test("donde las conoce se le deja todo al navegador", (t) => {
  const { dialog, isOpen } = page(t);
  dialog.showModal = () => dialog.setAttribute("open", "");
  openDialog(dialog);
  assert.deepEqual([isOpen(), dialog.hasAttribute("data-plain"), dialog.close], [true, false, undefined]);
});

test("toda ventana de la app tiene un botón que la cierra", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const files = readdirSync(root, { recursive: true }).filter((name) => name.endsWith(".tsx")).map((name) => [name, readFileSync(join(root, name), "utf8")]);
  const windows = files.filter(([, code]) => /<dialog\b/.test(code));
  assert.ok(windows.length >= 5);
  for (const [name, code] of windows) {
    // La del cobro vuelve a abrirse si algo la cierra, porque alguien puede estar pagando: se sale con su cruz, que lo anula
    const stays = /onClose=\{\(\) => openDialog\(/.test(code);
    assert.match(code, stays ? /<button[^>]*onClick=\{alAnular\}/ : /<form method="dialog"|<button[^>]*onClick=\{\(\) => dialog\.current\?\.close\(\)\}/, name);
  }
});
