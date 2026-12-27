// GET /api/stand/<código>/caja/csv: lo que vendió el stand, una fila por venta, en el idioma de quien la baja.
import { NextResponse, type NextRequest } from "next/server";
import { chargesEnabled } from "@/server/cobros/caja.ts";
import { standOfRequest } from "@/server/cobros/pedido.ts";
import { buildSalesCsv } from "@/server/cobros/ventas.ts";
import { langOfRequest } from "@/server/pedido.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ codigo: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  const auth = await standOfRequest(request, (await params).codigo);
  if (auth.response) return auth.response;
  if (!(await chargesEnabled())) return NextResponse.json({ error: "closed" }, { status: 409 });
  const name = auth.stand.name.normalize("NFD").replace(/\p{M}+/gu, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "stand";
  return new NextResponse(await buildSalesCsv(auth.stand, auth.event, langOfRequest(request)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ventas-${name}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
