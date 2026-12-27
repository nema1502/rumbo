// Cómo se llama cada lugar en un evento. En un taller, lo que se entrega donde irían las poleras es el kit: se lo llama como lo
// que es en todos lados, en la bandeja, en el cartel que lleva en la isla y en la credencial.
import type { T } from "../i18n/index.ts";
import type { TemplateId } from "../lib/plantillas.ts";
import { placeKey } from "./places.ts";
import type { PlaceId } from "./types.ts";

/** "nombre" es el de la ficha ("La comida"), "corto" el del cartel ("Comida") y "ayuda" cómo funciona. */
export type PlaceTextForm = "nombre" | "corto" | "ayuda";

export function placeText(t: T, template: TemplateId | null, id: PlaceId, form: PlaceTextForm): string {
  return t(id === "shirts" && template === "taller" ? `mundo.lugar.kits.${form}` : placeKey(id, form));
}
