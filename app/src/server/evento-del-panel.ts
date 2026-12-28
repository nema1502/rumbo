// Solo se revela la dirección actual de un borrador a quien puede abrirlo.
import { redirect } from "next/navigation";
import { findEventBySlug } from "./kit/direccion.ts";
import { PANEL_KEY_QUERY, panelAccess } from "./panel-sesion.ts";
import { getRepo } from "./repo.ts";

type Query = Record<string, string | string[] | undefined>;

function queryString(query: Query): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    for (const one of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(name, one);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Sin acceso solo devolvemos el nombre si ya es público. Una dirección desconocida muestra la misma entrada. */
export async function panelEventBySlug(slug: string, rest: string, query: Query) {
  const key = query[PANEL_KEY_QUERY];
  if (typeof key === "string" && key) {
    const next = rest && rest !== "/publicando" ? `&next=${rest.slice(1)}` : "";
    redirect(`/api/admin/${encodeURIComponent(slug)}/entrar?k=${encodeURIComponent(key)}${next}`);
  }

  const found = await findEventBySlug(getRepo(), slug);
  const event = found?.event;
  const access = event ? await panelAccess(event) : null;
  if (found?.moved && (found.event.published || access)) redirect(`/admin/${encodeURIComponent(found.event.slug)}${rest}${queryString(query)}`);
  if (!event || !access) return { access: null, eventName: event?.published ? event.name : undefined };
  return { event, access };
}
