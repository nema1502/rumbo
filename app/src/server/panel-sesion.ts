// Lo que depende del pedido HTTP para entrar al panel: la cookie del panel, cómo se lee en las páginas y en las
// rutas de la API, y la comprobación que usan las páginas y las rutas. Al panel de un evento se entra de dos
// maneras: con la clave del evento (el enlace ?k=, que deja una ficha en su cookie; sirve para compartirla con quien
// coorganiza y para el servidor MCP) o con la sesión de la cuenta de organizador que lo creó o lo coorganiza
// (organizador.ts, coorganizar.ts).
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { eventRole, type EventRole } from "./coorganizar.ts";
import { findEventBySlug, oldSlugsOf } from "./kit/direccion.ts";
import { ORGANIZER_COOKIE, organizerFromRequest, resolveOrganizerSession } from "./organizador.ts";
import { getOrCreateOrganizerKey, verifyOrganizerKey } from "./panel.ts";
import { getRepo, type EventRecord, type Organizer } from "./repo.ts";

/** El parámetro con el que la clave llega en el enlace: /admin/<evento>?k=... */
export const PANEL_KEY_QUERY = "k";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

const PANEL_COOKIE_PREFIX = "rumbo.panel.";

export function panelCookieName(slug: string): string {
  return `${PANEL_COOKIE_PREFIX}${slug}`;
}

/**
 * Lo que va en la cookie: no es la clave sino una ficha que sale de ella, abre un solo evento y vence a los treinta días.
 * Quien copie la cookie no tiene la clave, y cambiar la clave cierra todas las sesiones que salieron de la anterior.
 */
export function panelTicket(eventId: string, key: string, now: number = Date.now()): string {
  const expires = Math.floor(now / 1000) + COOKIE_MAX_AGE;
  return `${expires}.${ticketMac(eventId, key, expires)}`;
}
const TICKET_RE = /^(\d{10,11})\.([A-Za-z0-9_-]{43})$/;
const ticketMac = (eventId: string, key: string, expires: number): string => createHmac("sha256", key).update(`rumbo.panel:${eventId}:${expires}`, "utf8").digest("base64url");

/** Si lo que trae el navegador abre ese panel: la ficha de su cookie, o la clave misma (el enlace ?k=, y las cookies de antes de la ficha). */
export async function opensPanel(eventId: string, given: string | null | undefined, now: number = Date.now()): Promise<boolean> {
  const [, expires, mac] = TICKET_RE.exec(given ?? "") ?? [];
  if (!expires || !mac) return verifyOrganizerKey(eventId, given);
  if (Number(expires) * 1000 <= now) return false;
  return timingSafeEqual(Buffer.from(ticketMac(eventId, await getOrCreateOrganizerKey(eventId), Number(expires))), Buffer.from(mac));
}

/** La ficha que trae el pedido de una página: la cookie de ese evento. */
export async function panelKeyFromCookies(slug: string): Promise<string | null> {
  return (await cookies()).get(panelCookieName(slug))?.value ?? null;
}

/** Lo que trae un pedido a la API para entrar: la clave en ?k=, o la ficha de la cookie. */
export function panelKeyFromRequest(request: NextRequest, slug: string): string | null {
  return request.nextUrl.searchParams.get(PANEL_KEY_QUERY) ?? request.cookies.get(panelCookieName(slug))?.value ?? null;
}

export function setPanelCookie(response: NextResponse, request: NextRequest, slug: string, ticket: string): void {
  response.cookies.set(panelCookieName(slug), ticket, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
    secure: request.nextUrl.protocol === "https:",
  });
}

/**
 * Lo mismo, desde una acción de servidor (crear un evento): ahí no hay respuesta propia donde poner la cookie y
 * una redirección a /api/.../entrar la haría el servidor por su cuenta, sin que el navegador la reciba.
 */
export async function rememberPanelTicket(slug: string, ticket: string): Promise<void> {
  const secure = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(panelCookieName(slug), ticket, { httpOnly: true, sameSite: "lax", path: "/", maxAge: COOKIE_MAX_AGE, secure });
}

export function clearPanelCookie(response: NextResponse, slug: string): void {
  response.cookies.set(panelCookieName(slug), "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

/** Al salir de la cuenta: borra la clave de todos los paneles que este navegador recordaba, no solo la de uno. */
export function clearPanelCookies(response: NextResponse, request: NextRequest): void {
  for (const { name } of request.cookies.getAll()) {
    if (name.startsWith(PANEL_COOKIE_PREFIX)) clearPanelCookie(response, name.slice(PANEL_COOKIE_PREFIX.length));
  }
}

/**
 * A dónde puede volver /admin después de entrar como organizador (?volver=): solo una ruta propia del panel, que
 * empiece con /admin/. Nada de otro sitio ("//otro", "/\otro", "https://..."), ni caracteres de control, ni algo que
 * al resolverse salga de /admin/. Si no sirve, null y /admin muestra Mis eventos.
 */
export function safeReturnPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 300 || !raw.startsWith("/admin/")) return null;
  if (/[\\\u0000-\u001F\u007F]/.test(raw) || raw.startsWith("//")) return null;
  try {
    const url = new URL(raw, "http://rumbo.invalid");
    if (url.origin !== "http://rumbo.invalid" || !url.pathname.startsWith("/admin/")) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/** Una redirección a una ruta de la propia app. Relativa a propósito: así no depende de cómo llegue el host. */
export function seeOther(path: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

/** Cómo se entró al panel: con la clave del evento, o con la sesión de una cuenta del equipo (la dueña o quien coorganiza). */
export type PanelVia = "key" | "organizer";

export interface PanelAccess {
  via: PanelVia;
  /** La cuenta de organizador, cuando se entró con ella. */
  organizer: Organizer | null;
  /** Con la cuenta: si es la dueña o coorganiza. Sumar o sacar personas es solo de la dueña. Con la clave, null. */
  role: EventRole | null;
}

/**
 * Cómo entra al panel del evento quien trae esa ficha de sesión de organizador y esa clave del evento (cualquiera de
 * las dos puede faltar), o null si no tiene con qué. Primero la cuenta, si es la dueña o coorganiza: si la dueña abre
 * su propio enlace para compartir en el mismo navegador, la cookie de la clave no le cambia el panel a "modo clave"
 * (sin Mis eventos ni Tu equipo) por treinta días. Después, la clave.
 */
export async function resolvePanelAccess(event: EventRecord, organizerToken: string | null | undefined, panelKey: string | null | undefined, repo = getRepo()): Promise<PanelAccess | null> {
  const organizer = (await resolveOrganizerSession(repo, organizerToken))?.organizer ?? null;
  const role = organizer ? await eventRole(organizer, event) : null;
  if (organizer && role) return { via: "organizer", organizer, role };
  if (await opensPanel(event.id, panelKey)) return { via: "key", organizer: null, role: null };
  return null;
}

/**
 * La clave del evento entre las cookies: la de su dirección de ahora o, si quien organiza cambió la dirección del
 * borrador, la de una que tuvo antes (quien entró con el enlace viejo tiene la cookie con ese nombre).
 */
async function eventKeyFromCookies(get: (name: string) => string | undefined, event: EventRecord, first: string | null = null): Promise<string | null> {
  const now = first ?? get(panelCookieName(event.slug)) ?? null;
  if (now) return now;
  for (const old of await oldSlugsOf(event.id)) {
    const value = get(panelCookieName(old));
    if (value) return value;
  }
  return null;
}

/** Para las páginas de /admin/<evento> (y la vista previa de /e/<evento>): resolvePanelAccess con las cookies del pedido. */
export async function panelAccess(event: EventRecord): Promise<PanelAccess | null> {
  const jar = await cookies();
  const get = (name: string) => jar.get(name)?.value;
  const organizerToken = get(ORGANIZER_COOKIE);
  // La clave se busca solo si la cuenta no alcanza: las direcciones viejas son una consulta más.
  const viaOrganizer = organizerToken ? await resolvePanelAccess(event, organizerToken, null) : null;
  if (viaOrganizer) return viaOrganizer;
  return resolvePanelAccess(event, null, await eventKeyFromCookies(get, event));
}

type Authorized =
  | ({ event: EventRecord; response?: undefined } & PanelAccess)
  | { event?: undefined; via?: undefined; organizer?: undefined; role?: undefined; response: NextResponse };

/** Para las rutas de la API: el evento si la clave o la sesión sirven, o la respuesta que corresponde (404 o 401). */
export async function authorizePanelRequest(request: NextRequest, slug: string): Promise<Authorized> {
  // También por una dirección que el borrador tuvo antes: una pestaña abierta antes del cambio sigue andando.
  const event = (await findEventBySlug(getRepo(), slug))?.event;
  if (!event) return { response: NextResponse.json({ error: "not_found" }, { status: 404 }) };
  // Como en panelAccess: la sesión de la dueña gana sobre la cookie de la clave.
  const organizer = await organizerFromRequest(request);
  const role = organizer ? await eventRole(organizer, event) : null;
  if (organizer && role) return { event, via: "organizer", organizer, role };
  const key = await eventKeyFromCookies((name) => request.cookies.get(name)?.value, event, panelKeyFromRequest(request, slug));
  if (await opensPanel(event.id, key)) return { event, via: "key", organizer: null, role: null };
  return { response: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
}
