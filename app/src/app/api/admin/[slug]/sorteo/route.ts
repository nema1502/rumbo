// POST /api/admin/<evento>/sorteo, con el acceso del panel y solo desde la propia app: "Anotar ganador".
//   { code, proofUrl }: el código de la credencial que salió en el sorteo y el enlace (https) a su comprobante.
// Tiene que estar en la lista que congeló la pantalla en vivo; la credencial recibe el premio del sorteo y el
// enlace queda para el informe (src/server/sorteo.ts). Contesta { state } con el panel al día. Errores:
//   400 code, proof, not_in_list   lo que se escribió no sirve
//   409 no_prize, not_frozen, already, sold_out, full, busy   el evento no está para anotar a esa persona ahora
import { NextResponse, type NextRequest } from "next/server";
import { getPanelState } from "@/server/panel.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { getRepo } from "@/server/repo.ts";
import { recordRaffleWinner } from "@/server/sorteo.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ slug: string }> };

const BAD_INPUT = new Set(["code", "proof", "not_in_list"]);

export async function POST(request: NextRequest, { params }: Context) {
  if (!fromOwnSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.code !== "string" || typeof body.proofUrl !== "string") {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const repo = getRepo();
  const result = await recordRaffleWinner(repo, auth.event, { code: body.code, proofUrl: body.proofUrl });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: BAD_INPUT.has(result.error) ? 400 : 409 });
  return NextResponse.json({ state: await getPanelState(auth.event, repo) }, { headers: { "Cache-Control": "no-store" } });
}
