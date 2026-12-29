import assert from "node:assert/strict";
import { register, registerHooks } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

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
