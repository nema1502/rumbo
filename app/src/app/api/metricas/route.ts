import { type NextRequest, NextResponse } from "next/server";
import { teamMetrics } from "@/server/metricas-acceso.ts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const metrics = await teamMetrics(request);
  const headers = { "Cache-Control": "private, no-store" };
  if (!metrics) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  return NextResponse.json(metrics, { headers });
}
