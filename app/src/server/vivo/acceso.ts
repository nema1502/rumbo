// Quién puede ver la pantalla en vivo de un evento: quien abre su panel (la clave o la cuenta de organizador), o el
// proyector con la clave de su enlace, que no abre nada más. La de un evento de muestra, cualquiera.
import type { NextRequest, NextResponse } from "next/server";
import { SCREEN_KEY_QUERY } from "../../lib/pantalla.ts";
import { authorizePanelRequest } from "../panel-sesion.ts";
import { getEventGate } from "../presencia/tablas.ts";
import { getRepo, type EventRecord } from "../repo.ts";
import type { Viewer } from "./compartida.ts";
import { verifyScreenKey } from "./proyector.ts";

type Authorized = { event: EventRecord; viewer: Viewer; response?: undefined } | { event?: undefined; response: NextResponse };

/** En el evento de muestra los códigos de sus puestos ya son públicos: su pantalla la mira cualquiera, sin nombres (compartida.ts). */
export async function isSampleScreen(eventId: string): Promise<boolean> {
  return (await getEventGate(eventId))?.autoAuthorize === true;
}

/** Para las rutas de la API: el evento si puede verla, o la respuesta que corresponde (404 o 401). */
export async function authorizeScreenRequest(request: NextRequest, slug: string): Promise<Authorized> {
  const auth = await authorizePanelRequest(request, slug);
  if (auth.event) return { event: auth.event, viewer: "panel" };
  if (auth.response.status !== 401) return { response: auth.response };
  const event = await getRepo().getEventBySlug(slug);
  if (!event) return { response: auth.response };
  if (await verifyScreenKey(event.id, request.nextUrl.searchParams.get(SCREEN_KEY_QUERY))) return { event, viewer: "screen" };
  return (await isSampleScreen(event.id)) ? { event, viewer: "sample" } : { response: auth.response };
}
