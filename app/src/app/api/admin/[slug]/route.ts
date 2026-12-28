// GET /api/admin/<evento>: el estado del panel en JSON, para que el panel se actualice solo.
// PATCH: corregir los datos publicados. Ambos piden el mismo acceso que el panel.
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { BUSY } from "@/server/compartido.ts";
import { editEvent } from "@/server/editar-evento.ts";
import { withPublishTurn } from "@/server/kit/publicar.ts";
import { getRepo } from "@/server/repo.ts";
import { getPanelState } from "@/server/panel.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ slug: string }> };

const editSchema = z.object({
  version: z.string(),
  listOnly: z.boolean().optional(),
  name: z.string(),
  description: z.string(),
  startsAtLocal: z.string(),
  endsAtLocal: z.string(),
  place: z.string(),
  venue: z.string(),
  confirmExpiry: z.number().optional(),
});

export async function PATCH(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  const input = editSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "invalid" }, { status: 422 });
  const repo = getRepo();
  const result = await withPublishTurn(auth.event.id, async () => {
    const event = await repo.getEventById(auth.event.id);
    if (!event?.published) return NextResponse.json({ error: "draft" }, { status: 409 });
    const saved = await editEvent(repo, event, input.data);
    if (saved.ok) return NextResponse.json(saved);
    if (saved.error === "unavailable") return NextResponse.json(saved, { status: 503 });
    const status = saved.error === "expiry" || saved.error === "changed" ? 409 : saved.error === "description" ? 400 : 422;
    return NextResponse.json(saved, { status });
  });
  return result === BUSY ? NextResponse.json({ error: "busy" }, { status: 409 }) : result;
}

export async function GET(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  return NextResponse.json(await getPanelState(auth.event), { headers: { "Cache-Control": "no-store" } });
}
