// POST /api/admin/<evento>/publicar: un paso de publicar (src/server/kit/publicar.ts, publishStep). Crea el contrato
// de un solo tipo de credencial, primero los del asistente, y apenas tienen el suyo el evento queda publicado. La
// pantalla /admin/<evento>/publicando lo pide una y otra vez hasta que no queda nada, y el panel lo retoma con
// "Terminar de preparar". Pide lo mismo que el panel (la clave, o la sesión de la dueña o de quien coorganiza) y
// solo desde la propia app. Contesta 200 { published, done, total, publicDone, publicTotal, path }, con path la
// página pública (/e/<evento>); 409 { error: "busy" } si otro paso está corriendo (se pide de nuevo en un momento);
// 422 { error: <motivo> } si al borrador le falta algo (sin asistente gratis, sin cupo), ya creó todos los contratos
// que puede (too_many_contracts), su fecha ya pasó (past_date) o no sirve para el auspicio por persona (gate_date), y 502
// si el despliegue falló. Apenas el evento abre se crean los stands que se eligieron en su isla (world/after-publish.ts). El primer paso
// borra la cookie de "Publicar el evento" (publicar-pedido.ts).
import { NextResponse, type NextRequest } from "next/server";
import { solanaConfigured } from "@/server/red-evento.ts";
import { publishStep } from "@/server/kit/publicar.ts";
import { PUBLISH_INTENT_COOKIE } from "@/server/kit/publicar-pedido.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { fromOwnSite, langOfRequest } from "@/server/pedido.ts";
import { getRepo } from "@/server/repo.ts";
import { hasEnded } from "@/server/vivo/isla.ts";
import { openBooths } from "@/server/world/after-publish.ts";

export const dynamic = "force-dynamic";
// Un paso es un solo despliegue en la red de prueba (unos segundos): con un minuto sobra.
export const maxDuration = 60;

type Context = { params: Promise<{ slug: string }> };
const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest, { params }: Context) {
  if (!fromOwnSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) {
    auth.response.headers.set("Cache-Control", "no-store");
    return auth.response;
  }
  // Un borrador que se retoma después de su día: publicarlo abriría la inscripción de algo que ya terminó.
  if (!auth.event.published && hasEnded(auth.event)) return NextResponse.json({ error: "past_date" }, { status: 422, headers: NO_STORE });
  const chain = request.headers.get("x-rumbo-chain") ?? undefined;
  if ((chain !== undefined && chain !== "stellar" && chain !== "solana") || (chain === "solana" && !solanaConfigured())) {
    return NextResponse.json({ error: "network_unavailable" }, { status: 422, headers: NO_STORE });
  }
  const step = await publishStep(getRepo(), auth.event, undefined, chain);
  let response: NextResponse;
  if (!step.ok) {
    if (step.reason === "deploy_failed") console.error(`[publicar] No se pudo preparar una credencial de ${slug}: ${step.detail ?? ""}`);
    const status = step.reason === "busy" ? 409 : step.reason === "deploy_failed" ? 502 : 422;
    response = NextResponse.json({ error: step.reason }, { status, headers: NO_STORE });
  } else {
    const { published, done, total, publicDone, publicTotal } = step;
    if (published) await openBooths(auth.event, langOfRequest(request));
    response = NextResponse.json({ published, done, total, publicDone, publicTotal, path: `/e/${encodeURIComponent(auth.event.slug)}` }, { headers: NO_STORE });
  }
  // La cookie de "Publicar el evento" ya cumplió: volver a abrir /publicando de este borrador pide el botón.
  if (request.cookies.has(PUBLISH_INTENT_COOKIE)) response.cookies.set(PUBLISH_INTENT_COOKIE, "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
  return response;
}
