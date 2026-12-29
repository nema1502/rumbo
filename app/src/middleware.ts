// Lo que se decide antes de cada página. Primero, el dominio: quien llega por uno viejo pasa al de hoy
// (lib/dominio-viejo.ts). Después, el idioma: ?lang=es|en manda, si no la cookie, si no el del navegador, como la landing. Va
// en una cabecera para el servidor, y la cookie se escribe solo cuando la persona lo eligió con ?lang=.
//
// Corre en el borde, cerca de quien pide: por eso contesta también la dirección corta de armar (/armar), que solo manda a otra. Antes
// la contestaba el servidor, y despertarlo para eso eran hasta tres segundos.
import { NextResponse, type NextRequest } from "next/server";
import { fromShortAddress } from "./components/world/build/address.ts";
import { LANG_COOKIE, LANG_HEADER, LANG_QUERY, isLang, langFromBrowser } from "./i18n/types.ts";
import { oldHostRedirect } from "./lib/dominio-viejo.ts";

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const elsewhere = oldHostRedirect(
    { method: request.method, host: request.headers.get("host"), pathname, search },
    process.env.RUMBO_OLD_HOSTS,
    process.env.NEXT_PUBLIC_BASE_URL,
  );
  if (elsewhere) return NextResponse.redirect(elsewhere, 307);

  const fromQuery = request.nextUrl.searchParams.get(LANG_QUERY);
  const fromCookie = request.cookies.get(LANG_COOKIE)?.value;
  const lang = isLang(fromQuery) ? fromQuery : isLang(fromCookie) ? fromCookie : langFromBrowser(request.headers.get("accept-language"));

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(LANG_HEADER, lang);
  const build = fromShortAddress(pathname, request.nextUrl.searchParams);
  const response = build ? NextResponse.redirect(new URL(build, request.url), 307) : NextResponse.next({ request: { headers: requestHeaders } });
  if (isLang(fromQuery) && fromCookie !== fromQuery) {
    response.cookies.set(LANG_COOKIE, fromQuery, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  return response;
}

export const config = {
  // Todo menos los archivos estáticos y lo interno de Next
  matcher: ["/((?!_next/|api/|.*\\..*).*)"],
};
