"use server";
// Las acciones de /admin/<evento>/armar. guardarMundo guarda la isla y guardarBorrador, el formulario de "Todos los
// detalles" (y la dirección, si cambió). Con las dos, si se pidió publicar, se sigue a /admin/<evento>/publicando, que
// prepara las credenciales de a una con el avance a la vista. Hay que haber entrado al panel de ese evento (la cookie con
// su clave, o la sesión de la dueña o de quien coorganiza). El formulario siempre termina en una redirección: de vuelta al
// formulario (?detalle=1) con el aviso que corresponda, o a la pantalla de publicar.
//
// El evento se busca por su id (evento_id), no por la dirección: si alguien del equipo la cambió mientras otra
// persona editaba, guardar no se pierde. Y el formulario trae la huella del borrador como se mostró (version): si
// alguien guardó en el medio, no se pisa lo suyo y se vuelve al borrador con el aviso.
import { redirect } from "next/navigation";
import { getLang } from "@/i18n/server.ts";
import { BUSY } from "@/server/compartido.ts";
import { saveDraftForm } from "@/server/kit/guardar-borrador.ts";
import { getTemplate } from "@/server/kit/plantillas.ts";
import { rememberPublishIntent } from "@/server/kit/publicar-pedido.ts";
import { panelAccess, panelKeyFromCookies, rememberPanelTicket } from "@/server/panel-sesion.ts";
import { getRepo } from "@/server/repo.ts";
import { saveIsland, type SavedIsland } from "@/server/world/drafts.ts";
import type { WorldPlan } from "@/world/types.ts";

/**
 * Guarda la isla de un borrador. `version` es la huella con la que se abrió (openIsland): si alguien del equipo guardó en el
 * medio no se pisa lo suyo, y contesta "cambiado". Sin publicar no se va a ningún lado: devuelve la isla como quedó, con su
 * huella nueva. Si no se pudo, dice por qué (SAVE_ERRORS, en src/world/saving.ts) y lo armado sigue en la pantalla.
 */
export async function guardarMundo(eventId: string, version: string, plan: WorldPlan, publicar: boolean): Promise<SavedIsland> {
  const repo = getRepo();
  const event = typeof eventId === "string" ? await repo.getEventById(eventId) : null;
  if (!event) redirect("/admin");
  // No se lo manda a entrar: perdería lo que armó. La pantalla se lo pide.
  if (!(await panelAccess(event))) return { ok: false, error: "sesion" };
  const base = `/admin/${encodeURIComponent(event.slug)}`;
  const saved = await saveIsland(repo, event, { raw: plan, version, publishing: publicar === true }, await getLang());
  if (!saved.ok) {
    if (saved.error === "yaPublicado") redirect(base);
    return { ok: false, error: saved.error };
  }
  if (publicar !== true) return saved;
  await rememberPublishIntent(event.id);
  redirect(`${base}/publicando`);
}

/** El formulario de los detalles de un borrador, con lo que tiene que avisar. */
function detailsPath(slug: string, notice: Record<string, string>): string {
  return `/admin/${encodeURIComponent(slug)}/armar?${new URLSearchParams({ detalle: "1", ...notice }).toString()}`;
}

export async function guardarBorrador(formData: FormData): Promise<void> {
  const id = String(formData.get("evento_id") ?? "");
  const shown = String(formData.get("version") ?? "");
  const action = String(formData.get("accion") ?? "guardar");
  const repo = getRepo();
  const event = id ? await repo.getEventById(id) : null;
  // Un evento que ya no existe: a Mis eventos, nunca a la portada pública.
  if (!event) redirect("/admin");
  const base = `/admin/${encodeURIComponent(event.slug)}`;
  const access = await panelAccess(event);
  if (!access) redirect(`${base}/armar`);
  if (event.published) redirect(base);
  const spec = getTemplate(event.template);
  if (!spec) redirect(base);

  const saved = await saveDraftForm(repo, event, spec, formData, shown, await getLang());

  if (saved === BUSY) redirect(detailsPath(event.slug, { error: "publicando" }));
  const now = `/admin/${encodeURIComponent(saved.slug)}`;
  if (!saved.ok) {
    if (saved.error === "yaPublicado") redirect(now);
    // Con un problema de la dirección, el campo vuelve con lo que se probó, no con la de antes.
    redirect(detailsPath(saved.slug, { error: saved.error, ...(saved.tried ? { direccion: saved.tried } : {}) }));
  }
  if (saved.moved && access.via === "key") {
    // La clave del panel vive en una cookie con el nombre del evento: con la dirección nueva, se guarda con la nueva.
    const ticket = await panelKeyFromCookies(event.slug);
    if (ticket) await rememberPanelTicket(saved.slug, ticket);
  }
  if (action === "vista") redirect(`/e/${encodeURIComponent(saved.slug)}?vista=1`);
  if (action !== "publicar") redirect(detailsPath(saved.slug, { guardado: "1", ...(saved.moved ? { movida: "1" } : {}) }));
  // La pantalla de publicar arranca sola solo si viene de acá: un enlace de otro sitio no publica nada.
  await rememberPublishIntent(event.id);
  redirect(`${now}/publicando`);
}
