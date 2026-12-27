// POST /api/organizador/salir: cierra la sesión (la borra de la base), borra su cookie, la que avisa que hay sesión y
// las claves de los paneles que recordaba este navegador, y vuelve a /admin. Lo que no puede borrar es el historial: el
// enlace de una credencial lleva su clave, y quien lo abra desde ahí la ve. Al lado de "Cerrar sesión" se dice.
// Solo por POST y solo desde la propia app: un formulario de otro sitio no le cierra la sesión a nadie (403).
import { NextResponse, type NextRequest } from "next/server";
import { ORGANIZER_COOKIE, clearOrganizerCookie, logoutOrganizer } from "@/server/organizador.ts";
import { clearPanelCookies, seeOther } from "@/server/panel-sesion.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!fromOwnSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  await logoutOrganizer(getRepo(), request.cookies.get(ORGANIZER_COOKIE)?.value);
  const response = seeOther("/admin");
  clearOrganizerCookie(response);
  clearPanelCookies(response, request);
  return response;
}
