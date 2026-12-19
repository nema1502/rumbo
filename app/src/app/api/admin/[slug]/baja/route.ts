import type { NextRequest } from "next/server";
import { isValidPassId } from "@/lib/qr-codec.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return Response.json({ error: "bad_request" }, { status: 400 });
  const body = await request.json().catch(() => null);
  if (typeof body?.passId !== "string" || !isValidPassId(body.passId)) return Response.json({ error: "bad_request" }, { status: 400 });
  if (!await getRepo().revokePass(auth.event.id, body.passId)) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
