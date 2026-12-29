// GET /api/admin/<evento>/ventas: lo que vendió cada stand y el total, para quien organiza. { sales: null } si el evento no
// tiene stands. Nunca quién compró.
import { NextResponse, type NextRequest } from "next/server";
import { eventSales } from "@/server/cobros/ventas.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ slug: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  const auth = await authorizePanelRequest(request, (await params).slug);
  if (auth.response) return auth.response;
  return NextResponse.json({ sales: await eventSales(auth.event) }, { headers: { "Cache-Control": "no-store" } });
}
