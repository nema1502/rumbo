// Lo que queda de un evento que ya pasó: a dónde lleva el botón de su página, que ya no puede ser inscribirse.
import { isOver } from "../../components/album/shelf.ts";
import { VIEW_QUERY } from "../../lib/pantalla.ts";
import { replayedEvent } from "../../lib/replayed-event.ts";
import { sponsorshipState } from "../presencia/pozo-evento.ts";
import type { EventRecord } from "../repo.ts";
import { isSampleScreen } from "../vivo/acceso.ts";

export interface LookBack {
  href: string;
  label: "evento.repetido.ver" | "evento.pasado.ver";
}

/**
 * Una repetición con nombres inventados lleva a la gente por la que se pagó. Un evento de muestra, a su día otra vez, que lo mira
 * cualquiera. Null en los demás: su pared es de quien organiza.
 */
export async function lookBack(event: Pick<EventRecord, "id" | "name" | "slug" | "startsAt" | "endsAt">, now = Date.now()): Promise<LookBack | null> {
  if (replayedEvent(event.name) !== null) {
    const path = (await sponsorshipState(event.id, { chain: false }))?.path;
    if (path) return { href: path, label: "evento.repetido.ver" };
  }
  if (!isOver(event, now) || !(await isSampleScreen(event.id))) return null;
  return { href: `/vivo/${encodeURIComponent(event.slug)}?${new URLSearchParams(VIEW_QUERY.day)}`, label: "evento.pasado.ver" };
}
