import type { NextRequest } from "next/server";
import { deliverPass } from "@/server/evento/recordatorio.ts";
import { confirmRecipient, getMailer } from "@/server/mailer.ts";
import { fromOwnSite, readJsonText } from "@/server/pedido.ts";
import { getRepo } from "@/server/repo.ts";

export async function POST(request: NextRequest) {
  if (!fromOwnSite(request)) return new Response(null, { status: 403 });
  const confirmed = await confirmRecipient(await readJsonText(request, "token", 64));
  if (!confirmed) return new Response(null, { status: 400 });
  // El pase pudo darse de baja desde que salió la confirmación. A quien ya entró sí se le manda: con él almuerza y vota.
  // Nunca se devuelve su enlace al navegador.
  let eventName: string | undefined;
  try {
    const view = await getRepo().getPassView(confirmed.passId);
    if (view && view.pass.status !== "pending" && !view.pass.revokedAt && confirmed.matches(view.person.email)) {
      eventName = view.event.name;
      await deliverPass(view, { lang: confirmed.lang, mailer: getMailer() });
    }
  } catch {
    console.warn("[correo] Dirección confirmada, pero no se pudo enviar el enlace.");
  }
  if (eventName) return Response.json({ eventName }, { headers: { "Cache-Control": "no-store" } });
  return new Response(null, { status: 200 });
}
