// Lo que se decide antes de cada página. Primero, el dominio: quien llega por uno viejo pasa al de hoy
// (lib/dominio-viejo.ts). Después, el idioma: ?lang=es|en manda, si no la cookie, si no castellano. Va en una
// cabecera para el servidor, y la cookie se escribe solo cuando la persona lo eligió con ?lang=: si se guardara
// siempre, quien nunca eligió quedaría en castellano también en la landing, que mira el idioma del navegador.
import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LANG, LANG_COOKIE, LANG_HEADER, LANG_QUERY, isLang } from "./i18n/types.ts";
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
  const lang = isLang(fromQuery) ? fromQuery : isLang(fromCookie) ? fromCookie : DEFAULT_LANG;

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(LANG_HEADER, lang);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (isLang(fromQuery) && fromCookie !== fromQuery) {
    response.cookies.set(LANG_COOKIE, fromQuery, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  return response;
}

export const config = {
  // Todo menos los archivos estáticos y lo interno de Next
  matcher: ["/((?!_next/|api/|.*\\..*).*)"],
};
