// Las direcciones de la pantalla de armar. El tipo de evento va en ellas: así "atrás" vuelve a las seis islas en vez de salir
// de la página, y se puede pasar el enlace para armar una hackatón.
import { isTemplateId, type TemplateId } from "../../../lib/plantillas.ts";

const NEW_PATH = "/admin/nuevo";
const TEMPLATE_QUERY = "plantilla";
/** Con esto en la dirección va el formulario de siempre: tiene todos los detalles y no necesita JavaScript. */
export const DETAILS_QUERY = "detalle";

const withQuery = (path: string, query: Record<string, string>): string => {
  const text = new URLSearchParams(query).toString();
  return text ? `${path}?${text}` : path;
};
const ofTemplate = (template: TemplateId | null): Record<string, string> => (template ? { [TEMPLATE_QUERY]: template } : {});

/** La isla de un evento nuevo de ese tipo, o las seis para elegir. */
export const newIslandHref = (template: TemplateId | null): string => withQuery(NEW_PATH, ofTemplate(template));
export const newFormHref = (template: TemplateId | null): string => withQuery(NEW_PATH, { ...ofTemplate(template), [DETAILS_QUERY]: "1" });

/** Un borrador ya guardado, como isla y como formulario. */
export const draftIslandHref = (slug: string): string => `/admin/${encodeURIComponent(slug)}/armar`;
export const draftFormHref = (slug: string): string => withQuery(draftIslandHref(slug), { [DETAILS_QUERY]: "1" });

/** Entrar con la cuenta y volver a esa página del panel. */
export const signInHref = (back: string): string => withQuery("/admin", { volver: back });

export function templateIn(search: string): TemplateId | null {
  const id = new URLSearchParams(search).get(TEMPLATE_QUERY);
  return isTemplateId(id) ? id : null;
}
