// POST /api/admin/<evento>/escaneres: sacar a un celular de su puesto sin cambiar el código a los demás.
// Cuerpo: { code, scannerId }. La ficha de ese celular deja de valer en el acto (sus pedidos contestan
// 401 session_revoked) y los demás celulares del puesto siguen. Devuelve el estado del panel, con el
// celular fuera. Pide la clave de organizador, como el resto de las rutas. Queda anotado quién lo pidió (recordPanelAction).
// Si era de la Puerta y contaba gente para un auspicio, después de contestar también deja de contar.
import { NextResponse, type NextRequest } from "next/server";
import { getPanelState, recordPanelAction, resolveStationCode } from "@/server/panel.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { retireAfterReply } from "@/server/presencia/despues.ts";
import { revokeScanner } from "@/server/sesion-escaner.ts";
import { normalizeStationCode } from "@/lib/station-code.ts";

export const dynamic = "force-dynamic";
// Contesta enseguida. Lo que queda después habla con la red de prueba.
export const maxDuration = 300;

type Context = { params: Promise<{ slug: string }> };

export async function POST(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.code !== "string" || typeof body.scannerId !== "string" || !body.scannerId.trim()) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  // El id del celular lo escribió el escáner: sin controles (Postgres no los guarda) y de a sesenta y cuatro.
  const scannerId = body.scannerId.trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 64);
  const code = normalizeStationCode(body.code);
  const hecho = await revokeScanner(auth.event.id, code, scannerId);
  if (!hecho) return NextResponse.json({ error: "not_found" }, { status: 404 });
  await recordPanelAction(auth.event, auth, "scanner_removed");
  if ((await resolveStationCode(code))?.kind === "gate") retireAfterReply(auth.event.id, scannerId);
  return NextResponse.json({ state: await getPanelState(auth.event) }, { headers: { "Cache-Control": "no-store" } });
}
