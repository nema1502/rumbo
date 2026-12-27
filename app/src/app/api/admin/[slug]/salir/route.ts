// POST /api/admin/<evento>/salir: borra la cookie del panel y vuelve a la puerta con llave.
import { type NextRequest, NextResponse } from "next/server";
import { clearPanelCookie, seeOther } from "@/server/panel-sesion.ts";
import { fromOwnSite } from "@/server/pedido.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ slug: string }> };

export async function POST(request: NextRequest, { params }: Context) {
  if (!fromOwnSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { slug } = await params;
  const response = seeOther(`/admin/${slug}`);
  clearPanelCookie(response, slug);
  return response;
}
