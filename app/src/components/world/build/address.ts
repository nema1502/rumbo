// La dirección de la pantalla de armar. El tipo de evento va en ella: así "atrás" vuelve a las seis islas en vez de salir de
// la página, y se puede pasar el enlace de una hackatón a medio elegir.
import { isTemplateId, type TemplateId } from "../../../lib/plantillas.ts";

const PATH = "/admin/nuevo";
const TEMPLATE_QUERY = "plantilla";
/** Con esto en la dirección va el formulario de siempre, entero. */
export const DETAILS_QUERY = "detalle";

export function buildHref(template: TemplateId | null): string {
  return template ? `${PATH}?${TEMPLATE_QUERY}=${template}` : PATH;
}

/** El formulario de siempre para ese tipo de evento. */
export function detailsHref(template: TemplateId): string {
  return `${buildHref(template)}&${DETAILS_QUERY}=1`;
}

/** Entrar con la cuenta y volver a esa página del panel. */
export function signInHref(back: string): string {
  return `/admin?volver=${encodeURIComponent(back)}`;
}

export function templateIn(search: string): TemplateId | null {
  const id = new URLSearchParams(search).get(TEMPLATE_QUERY);
  return isTemplateId(id) ? id : null;
}
