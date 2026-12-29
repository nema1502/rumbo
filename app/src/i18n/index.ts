// Une los diccionarios de las áreas y da el helper t(clave) a partir de un idioma.
// En el servidor se usa getT() de ./server.ts; en el cliente, useT() de ./client.tsx.
import { escena } from "./escena.ts";
import { auspicia } from "./auspicia.ts";
import { auspiciar } from "./auspiciar.ts";
import { cobros } from "./cobros.ts";
import { comun } from "./comun.ts";
import { cuenta } from "./cuenta.ts";
import { evento } from "./evento.ts";
import { escaner } from "./escaner.ts";
import { informe } from "./informe.ts";
import { insignia } from "./insignia.ts";
import { kit } from "./kit.ts";
import { muestra } from "./muestra.ts";
import { mundo } from "./mundo.ts";
import { mundoArmar } from "./mundo-armar.ts";
import { mundoCamino } from "./mundo-camino.ts";
import { mundoVivo } from "./mundo-vivo.ts";
import { panel } from "./panel.ts";
import { pase } from "./pase.ts";
import { perfil } from "./perfil.ts";
import { personaje } from "./personaje.ts";
import { pozo } from "./pozo.ts";
import { stands } from "./stands.ts";
import { vivo } from "./vivo.ts";
import { verificacion } from "./verificacion.ts";
import { voto } from "./voto.ts";
import type { AreaDictionary, Lang, Messages } from "./types.ts";
import { translateMessage, type T, type Vars } from "./format.ts";

export { fill, otherLang, formatDate, sameDay, formatAmount, type T, type Vars } from "./format.ts";
export { LANGS, DEFAULT_LANG, LANG_COOKIE, LANG_HEADER, LANG_QUERY, isLang, langFromBrowser } from "./types.ts";
export type { Lang, Messages, AreaDictionary } from "./types.ts";

const AREAS: readonly AreaDictionary[] = [
  comun, cuenta, perfil, evento, escaner, panel, stands, vivo, verificacion, kit, voto, pozo, informe, muestra, mundo, mundoArmar, mundoVivo, mundoCamino, escena, pase, personaje, insignia, auspicia, auspiciar, cobros,
];

const allAreas = (lang: Lang): Messages => AREAS.reduce<Messages>((all, area) => ({ ...all, ...area[lang] }), {});

// Tanto el layout como la credencial guardada entregan un solo idioma al proveedor, ya con el respaldo en castellano.
function buildDictionaries(): Record<Lang, Messages> {
  const es = allAreas("es");
  return { es, en: { ...es, ...allAreas("en") } };
}

// Si solo se usa un formato desde este módulo, el empaquetador puede omitir la mezcla.
export const dictionaries = /* @__PURE__ */ buildDictionaries();

/**
 * Traduce una clave. Si falta en el idioma pedido cae al castellano, y si falta ahí devuelve la clave. Con la
 * cadena en Solana, la plantilla nombra a Solana (src/lib/cadena.ts) antes de rellenar los huecos.
 */
export function translate(lang: Lang, key: string, vars?: Vars): string {
  return translateMessage(dictionaries[lang], key, vars);
}

export function makeT(lang: Lang): T {
  return (key, vars) => translate(lang, key, vars);
}
