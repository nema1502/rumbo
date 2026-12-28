"use server";
// Las acciones de /admin/nuevo, donde un evento se arma de dos maneras: tocando la isla (publicarMundo) o con el formulario
// de siempre (crearBorrador). Quién puede crear y con qué topes es lo mismo para las dos (server/kit/crear-evento.ts): con
// la sesión de organizador el evento queda a nombre de esa cuenta, y el panel entra con la sesión; sin ella, hace falta la
// clave de la casa donde el servidor la pide, y se entra con la clave del evento recién creada.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getLang } from "@/i18n/server.ts";
import { createEventAs, type Creator } from "@/server/kit/crear-evento.ts";
import { isTemplateId } from "@/server/kit/plantillas.ts";
import { rememberPublishIntent } from "@/server/kit/publicar-pedido.ts";
import { clientKey } from "@/server/limites.ts";
import { organizerFromCookies } from "@/server/organizador.ts";
import { getOrCreateOrganizerKey } from "@/server/panel.ts";
import { panelTicket, rememberPanelTicket } from "@/server/panel-sesion.ts";
import { getRepo, type EventRecord } from "@/server/repo.ts";
import { createFromPlan, type CreatedIsland } from "@/server/world/drafts.ts";
import type { SaveNext } from "@/world/saving.ts";
import type { WorldPlan } from "@/world/types.ts";

const FIELDS = ["nombre", "cuando", "ciudad", "lugar", "organiza", "cupo"] as const;
/** A dónde se sigue con el evento recién creado, desde /admin/<evento>. */
const NEXT_PAGE: Record<SaveNext, string> = { publish: "/publicando", keep: "/armar?guardado=1", details: "/armar?detalle=1" };

/** Quién está pidiendo crear: su cuenta, si entró, y desde dónde. */
async function creatorOfRequest(key: string): Promise<Creator> {
  return { organizer: await organizerFromCookies(), key, requester: clientKey(await headers()) };
}

/**
 * Sin cuenta, quien crea el evento entra a su panel con la clave que se acaba de armar: la cookie se pone acá mismo, porque
 * una redirección a /api/.../entrar la resuelve el servidor y el navegador nunca recibiría esa cookie.
 */
async function letIntoPanel({ organizer }: Creator, event: EventRecord): Promise<void> {
  if (!organizer) await rememberPanelTicket(event.slug, panelTicket(event.id, await getOrCreateOrganizerKey(event.id)));
}

/**
 * Crea el evento con la isla entera de una vez y sigue a donde se pidió: a publicarlo, por ejemplo. Si no se pudo, dice por
 * qué (SAVE_ERRORS, en src/world/saving.ts) y la isla queda como estaba en la pantalla. El plan llega del navegador: lo
 * revisa createFromPlan.
 */
export async function publicarMundo(plan: WorldPlan, next: SaveNext, clave?: string): Promise<Extract<CreatedIsland, { ok: false }>> {
  const creator = await creatorOfRequest(typeof clave === "string" ? clave.trim() : "");
  const created = await createFromPlan(getRepo(), creator, plan, await getLang(), next === "publish");
  if (!created.ok) return created;
  const { event, problem } = created;
  await letIntoPanel(creator, event);
  const base = `/admin/${encodeURIComponent(event.slug)}`;
  if (problem) redirect(`${base}/armar?error=${problem}`);
  if (next === "publish") await rememberPublishIntent(event.id);
  redirect(base + (Object.hasOwn(NEXT_PAGE, next) ? NEXT_PAGE[next] : NEXT_PAGE.keep));
}

/** El formulario: crea el borrador desde la plantilla y sigue en el de los detalles. Si algo está mal, vuelve con lo que se había escrito. */
export async function crearBorrador(formData: FormData): Promise<void> {
  const field = (name: string) => String(formData.get(name) ?? "").trim();
  const template = field("plantilla");
  if (!isTemplateId(template)) redirect("/admin/nuevo");

  const creator = await creatorOfRequest(field("clave"));
  const created = await createEventAs(getRepo(), creator, {
    template,
    lang: await getLang(),
    name: field("nombre"),
    startsAtLocal: field("cuando"),
    place: field("ciudad"),
    venue: field("lugar") || null,
    organizerName: field("organiza"),
    capacity: field("cupo") ? Number(field("cupo")) : null,
  });
  if (!created.ok) {
    // Acá la clave tiene su casillero: que falte es lo mismo que una que no abre.
    const params = new URLSearchParams({ plantilla: template, error: created.error === "cuenta" ? "clave" : created.error });
    for (const name of FIELDS) if (field(name)) params.set(name, field(name));
    redirect(`/admin/nuevo?${params.toString()}`);
  }
  await letIntoPanel(creator, created.event);
  redirect(`/admin/${encodeURIComponent(created.event.slug)}${NEXT_PAGE.details}`);
}
