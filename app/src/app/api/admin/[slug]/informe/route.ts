// POST /api/admin/<evento>/informe con { action: "share" | "stop" }: empieza o deja de compartir el informe con quien
// auspicia. Pide lo mismo que el panel, y solo desde la propia app. Contesta { path: "/informe/<enlace>" }, o
// { path: null } cuando se cortó; el origen lo pone el navegador.
import { NextResponse, type NextRequest } from "next/server";
import { reportPath, shareReport, stopSharingReport } from "@/server/informe/compartido.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { fromOwnSite } from "@/server/pedido.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ slug: string }> };

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest, { params }: Context) {
  if (!fromOwnSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  const body: unknown = await request.json().catch(() => null);
  const action = body && typeof body === "object" ? (body as Record<string, unknown>).action : undefined;
  if (action === "share") return NextResponse.json({ path: reportPath(await shareReport(auth.event.id)) }, { headers: NO_STORE });
  if (action === "stop") {
    await stopSharingReport(auth.event.id);
    return NextResponse.json({ path: null }, { headers: NO_STORE });
  }
  return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
}
