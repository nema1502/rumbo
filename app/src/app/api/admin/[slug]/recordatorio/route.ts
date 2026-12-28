import { NextResponse, type NextRequest } from "next/server";
import { resendCredentialLinks } from "@/server/evento/recordatorio.ts";
import { getMailer } from "@/server/mailer.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { fromOwnSite, langOfRequest, originOfRequest } from "@/server/pedido.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
// Diez envíos secuenciales de hasta cinco segundos, con margen para la base.
const PANEL_BATCH_SIZE = 10;
const NO_STORE = { "Cache-Control": "no-store" };

type Context = { params: Promise<{ slug: string }> };

export async function POST(request: NextRequest, { params }: Context) {
  if (!fromOwnSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) {
    auth.response.headers.set("Cache-Control", "no-store");
    return auth.response;
  }
  const result = await resendCredentialLinks(auth.event, PANEL_BATCH_SIZE, {
    mailer: getMailer(), lang: langOfRequest(request), origin: originOfRequest(request),
  });
  return NextResponse.json(result, { headers: NO_STORE });
}
