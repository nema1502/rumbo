import assert from "node:assert/strict";
import { register, registerHooks } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./lib/entorno.mjs"; // el alias "@/", con el que importan las pantallas

register("./lib/tsx.mjs", import.meta.url);

test("Armar y el traductor del cliente arrancan sin cargar los diccionarios completos", async () => {
  const loaded = new Set();
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      loaded.add(url);
      return nextLoad(url, context);
    },
  });
  try {
    await import("../src/i18n/client.tsx");
    await import("../src/components/world/build/state.ts");
    await import("../src/components/world/build/when.ts");
    await import("../src/lib/plantillas.ts");
  } finally {
    hooks.deregister();
  }
  for (const area of ["kit", "mundo-armar", "escena", "panel"]) {
    assert.ok(!loaded.has(new URL(`../src/i18n/${area}.ts`, import.meta.url).href), area);
  }
});

test("cobrar en un stand, y pagarle, tampoco bajan los diccionarios: los textos de esas pantallas llegan con la página", async () => {
  const loaded = [];
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      loaded.push(url);
      return nextLoad(url, context);
    },
  });
  try {
    await import("../src/components/cobros/Caja.tsx");
    await import("../src/components/cobros/Pagar.tsx");
    await import("../src/components/cobros/VolverAPagar.tsx");
    await import("../src/components/cobros/ChargeLink.tsx");
  } finally {
    hooks.deregister();
  }
  for (const screen of ["HojaVentas", "PayScene", "Comprobante"]) assert.ok(loaded.some((url) => url.endsWith(`/cobros/${screen}.tsx`)), screen);
  assert.deepEqual(loaded.filter((url) => /\/src\/i18n\/(?!client|format|types)/.test(url)), []);
});

test("el primer dibujo y la copia guardada usan el idioma del proveedor y los mismos textos que el servidor", async () => {
  const { I18nProvider, useT, useLang } = await import("../src/i18n/client.tsx");
  const { dictionaries, makeT } = await import("../src/i18n/index.ts");
  function sample(t) {
    return [t("nav.inicio"), t("kit.beneficio.comidaDia", { comida: "Pizza", dia: 2 }), t("sin.traduccion")].join(" / ");
  }
  function Label() {
    return `${useLang()}: ${sample(useT())}`;
  }
  for (const lang of ["es", "en"]) {
    const saved = createElement(I18nProvider, { lang, messages: dictionaries[lang] }, createElement(Label));
    const outer = lang === "es" ? "en" : "es";
    const html = renderToStaticMarkup(createElement(I18nProvider, { lang: outer, messages: dictionaries[outer] }, saved));
    assert.equal(html, `${lang}: ${sample(makeT(lang))}`);
  }
});
