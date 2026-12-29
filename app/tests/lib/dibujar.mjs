// Dibuja un componente de la app como lo hace el servidor, y cuenta las palabras que quedan a la vista. Es la misma regla con
// la que se miran las pantallas: no cuentan los nombres, las fechas, los lugares ni los números (data-dato), lo que solo
// escucha un lector de pantalla (.oculto-visual) ni lo que está cerrado (hidden).
import { register } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
// La dirección de la página: el botón del idioma la lee, y va en el menú de toda escena.
import navigation from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";

register("./tsx.mjs", import.meta.url);
const { I18nProvider } = await import("../../src/i18n/client.tsx");
const { dictionaries } = await import("../../src/i18n/index.ts");

export function dibujar(componente, props, lang = "es") {
  const pagina = createElement(I18nProvider, { lang, messages: dictionaries[lang] }, createElement(componente, props));
  return renderToStaticMarkup(createElement(navigation.SearchParamsContext.Provider, { value: new URLSearchParams() }, pagina));
}

const SIN_CIERRE = new Set(["input", "br", "img", "meta", "link", "hr"]);
const NO_CUENTA = /^(?:svg|style|script|noscript|textarea|title)$|\sdata-dato(?=[\s=>/]|$)|\shidden(?=[\s=>/]|$)|class="[^"]*\boculto-visual\b/;

/** Los textos a la vista, en orden. */
export function aLaVista(html) {
  const abiertas = [];
  const textos = [];
  for (const [, cierra, nombre, atributos = "", texto] of html.matchAll(/<(\/)?([a-z][\w-]*)([^>]*)>|([^<]+)/gi)) {
    if (texto !== undefined) {
      if (!abiertas.some(({ oculta }) => oculta) && texto.trim()) textos.push(texto.trim());
    } else if (cierra) {
      while (abiertas.length > 0 && abiertas.pop().nombre !== nombre);
    } else if (!SIN_CIERRE.has(nombre) && !atributos.endsWith("/")) {
      abiertas.push({ nombre, oculta: NO_CUENTA.test(nombre) || NO_CUENTA.test(atributos) });
    }
  }
  return textos;
}

export const palabras = (html) => aLaVista(html).join(" ").split(/\s+/).filter((palabra) => /\p{L}/u.test(palabra)).length;
