// Cómo se llama cada lugar en la pantalla de armar. En un taller, lo que se entrega donde irían las poleras es el kit: se lo
// llama como lo que es, igual que en la credencial.
import type { T } from "../../../i18n/index.ts";
import type { TemplateId } from "../../../lib/plantillas.ts";
import { placeKey } from "../../../world/places.ts";
import type { PlaceId } from "../../../world/types.ts";

/** "nombre" es el de la ficha ("La comida"), "corto" el de la bandeja ("Comida") y "frase" lo que hace. */
export type PlaceTextForm = "nombre" | "corto" | "frase";

export function placeText(t: T, template: TemplateId, id: PlaceId, form: PlaceTextForm): string {
  return t(id === "shirts" && template === "taller" ? `mundo.armar.kits.${form}` : placeKey(id, form));
}
