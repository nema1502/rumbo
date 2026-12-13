// POST /api/admin/<evento>/pollar: "Reintentar" del panel. Le vuelve a avisar a Pollar de los contratos que no
// aceptó al publicar (kit/publicar.ts, retryPollarNotices) y contesta { state } con el estado nuevo del panel: los que
// Pollar aceptó dejan de figurar en state.pollarRejected. Pide lo mismo que el panel (la clave, o la sesión de la
// dueña o de quien coorganiza) y solo desde la propia app: 401 sin acceso, 403 desde otro sitio.
import { NextResponse, type NextRequest } from "next/server";
import { retryPollarNotices } from "@/server/kit/publicar.ts";
import { getPanelState } from "@/server/panel.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
// Cada aviso espera a Pollar hasta 15 segundos (pollar-politica.ts), uno por tipo de credencial.
export const maxDuration = 300;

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
  const repo = getRepo();
  await retryPollarNotices(repo, auth.event);
  return NextResponse.json({ state: await getPanelState(auth.event, repo) }, { headers: NO_STORE });
}
