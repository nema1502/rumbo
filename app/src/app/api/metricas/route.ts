import { type NextRequest, NextResponse } from "next/server";
import { attendanceLabels, metricas, percent } from "@/i18n/metricas.ts";
import { LANG_COOKIE, LANG_HEADER } from "@/i18n/types.ts";
import { teamAccess, teamMetrics } from "@/server/metricas-acceso.ts";
import { eventTable } from "@/server/metricas.ts";
import { csvCell } from "@/server/panel.ts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404, headers });
  const params = request.nextUrl.searchParams;
  if (params.get("formato") === "csv") {
    if (!await teamAccess(request)) return notFound();
    const lang = (request.headers.get(LANG_HEADER) ?? request.cookies.get(LANG_COOKIE)?.value) === "en" ? "en" : "es";
    const events = await eventTable(params.get("dias"));
    const rows = events.map((e) => [e.title ?? metricas[lang].draft, e.issued, e.checkedIn, percent(lang, e.ratio)]);
    const csv = [attendanceLabels(lang), ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    return new NextResponse(`\uFEFF${csv}\r\n`, { headers: {
      ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="rumbo.csv"',
    } });
  }
  const metrics = await teamMetrics(request);
  return metrics ? NextResponse.json(metrics, { headers }) : notFound();
}
