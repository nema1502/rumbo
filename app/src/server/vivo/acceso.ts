// Quién puede ver la pantalla en vivo de un evento: quien abre su panel (la clave o la cuenta de organizador), o el
// proyector con la clave de su enlace, que no abre nada más. La de un evento de muestra, cualquiera.
import type { NextRequest, NextResponse } from "next/server";
import { SCREEN_KEY_QUERY } from "../../lib/pantalla.ts";
import { authorizePanelRequest } from "../panel-sesion.ts";
import { getEventGate } from "../presencia/tablas.ts";
import { getRepo, type EventRecord } from "../repo.ts";
import { verifyScreenKey } from "./proyector.ts";

type Authorized = { event: EventRecord; response?: undefined } | { event?: undefined; response: NextResponse };

/** En el evento de muestra la gente es inventada y los códigos de sus puestos ya son públicos: su pantalla no guarda nada. */
export async function isSampleScreen(eventId: string): Promise<boolean> {
  return (await getEventGate(eventId))?.autoAuthorize === true;
}

/** Para las rutas de la API: el evento si puede verla, o la respuesta que corresponde (404 o 401). */
export async function authorizeScreenRequest(request: NextRequest, slug: string): Promise<Authorized> {
  const auth = await authorizePanelRequest(request, slug);
  if (auth.event) return { event: auth.event };
  if (auth.response.status !== 401) return { response: auth.response };
  const event = await getRepo().getEventBySlug(slug);
  if (!event) return { response: auth.response };
  const opens = (await verifyScreenKey(event.id, request.nextUrl.searchParams.get(SCREEN_KEY_QUERY))) || (await isSampleScreen(event.id));
  return opens ? { event } : { response: auth.response };
}
