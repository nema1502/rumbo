// Lo que las rutas de la API leen del pedido: el idioma (?lang=, la cookie que quedó al elegirlo, o el del navegador) y de dónde
// se pidió (para que en desarrollo los enlaces de los correos y de las respuestas abran en el mismo servidor).
import type { NextRequest } from "next/server";
import { LANG_COOKIE, LANG_QUERY, isLang, langFromBrowser, type Lang } from "../i18n/index.ts";

export function langOfRequest(request: NextRequest): Lang {
  const fromQuery = request.nextUrl.searchParams.get(LANG_QUERY);
  const fromCookie = request.cookies.get(LANG_COOKIE)?.value;
  return isLang(fromQuery) ? fromQuery : isLang(fromCookie) ? fromCookie : langFromBrowser(request.headers.get("accept-language"));
}

/** "http://localhost:3000" o "https://<host>": lo que puso la plataforma, o lo que dice el pedido. */
export function originOfRequest(request: NextRequest): string | null {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return null;
  const proto = request.headers.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Si un POST viene de la propia app y no de un formulario de otro sitio. Las rutas que ponen o borran una cookie de
 * sesión lo piden: SameSite=Lax frena que el navegador mande las cookies de Rumbo desde otro sitio, no que guarde
 * la que trae la respuesta. Con Origin, tiene que ser el de la app: el del pedido (como lo resuelve
 * originOfRequest, o la URL que vio el servidor) o el de NEXT_PUBLIC_BASE_URL. Sin Origin (curl, las pruebas, un
 * navegador viejo), vale si Sec-Fetch-Site dice same-origin o no viene.
 */
export function fromOwnSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    const site = request.headers.get("sec-fetch-site");
    return site === null || site === "same-origin";
  }
  // Las páginas de /admin van con Referrer-Policy: no-referrer, y con esa política el navegador manda
  // "Origin: null" en los POST de la propia app (un formulario o un fetch al mismo sitio). Se acepta solo si
  // Sec-Fetch-Site, que lo pone el navegador y una página no puede falsificar, dice same-origin.
  if (origin === "null") return request.headers.get("sec-fetch-site") === "same-origin";
  let claimed: string;
  try {
    claimed = new URL(origin).origin;
  } catch {
    return false;
  }
  const own = new Set<string>([request.nextUrl.origin]);
  const fromHeaders = originOfRequest(request);
  if (fromHeaders) own.add(fromHeaders);
  const base = process.env.NEXT_PUBLIC_BASE_URL;
  if (base) {
    try {
      own.add(new URL(base).origin);
    } catch {
      /* una NEXT_PUBLIC_BASE_URL mal escrita no abre nada */
    }
  }
  return own.has(claimed);
}

/** Un texto del cuerpo JSON del pedido ({ <campo>: "..." }), recortado a max; vacío si no viene o no es JSON. */
export async function readJsonText(request: NextRequest, field: string, max: number): Promise<string> {
  try {
    const body = (await request.json()) as Record<string, unknown> | null;
    const value = body?.[field];
    return typeof value === "string" ? value.slice(0, max) : "";
  } catch {
    return "";
  }
}
