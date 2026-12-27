// Cómo se llama cada lugar en la pantalla de armar. En un taller, lo que se entrega donde irían las poleras es el kit: se lo
// llama como lo que es, igual que en la credencial.
import type { Lang, T } from "../../../i18n/index.ts";
import type { TemplateId } from "../../../lib/plantillas.ts";
import { joinList } from "../../../server/evento/fecha.ts";
import { placeKey } from "../../../world/places.ts";
import type { PlaceId } from "../../../world/types.ts";

/** "nombre" es el de la ficha ("La comida"), "corto" el de la bandeja ("Comida") y "frase" lo que hace. */
export type PlaceTextForm = "nombre" | "corto" | "frase";

export function placeText(t: T, template: TemplateId, id: PlaceId, form: PlaceTextForm): string {
  return t(id === "shirts" && template === "taller" ? `mundo.armar.kits.${form}` : placeKey(id, form));
}

/** Para que un nombre entre en el medio de una frase: "La comida" es "la comida". */
export const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** "la puerta, la comida y el café". */
export function placesSentence(t: T, lang: Lang, template: TemplateId, ids: readonly PlaceId[]): string {
  return joinList(lang, ids.map((id) => lowerFirst(placeText(t, template, id, "nombre"))));
}
