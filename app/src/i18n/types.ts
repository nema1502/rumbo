// Lo que comparten los diccionarios, el middleware, el servidor y el cliente.
// Sin dependencias: este archivo también corre en el middleware (sin Node).

export const LANGS = ["es", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "es";

/** La cookie donde se recuerda el idioma y la cabecera con la que el middleware se lo pasa al servidor. */
export const LANG_COOKIE = "rumbo.lang";
export const LANG_HEADER = "x-rumbo-lang";
export const LANG_QUERY = "lang";

/** Un diccionario plano: clave con puntos ("inicio.titulo") y texto. */
export type Messages = Record<string, string>;
/** Cada área (comun, evento, escaner, panel) trae sus textos en los dos idiomas. */
export type AreaDictionary = Record<Lang, Messages>;

/**
 * El idioma del navegador (Accept-Language), para quien no eligió ninguno: el primero de su lista, con la misma regla
 * que la landing (site/rumbo.js). Castellano si empieza con "es", inglés si es otro, y castellano si no dice nada.
 */
export function langFromBrowser(acceptLanguage: string | null | undefined): Lang {
  const first = (acceptLanguage ?? "").split(",")[0]!.split(";")[0]!.trim().toLowerCase();
  if (!/^[a-z]/.test(first)) return DEFAULT_LANG;
  return first.startsWith("es") ? "es" : "en";
}

export function isLang(value: unknown): value is Lang {
  return typeof value === "string" && (LANGS as readonly string[]).includes(value);
}
