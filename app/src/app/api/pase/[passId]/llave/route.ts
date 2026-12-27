// POST /api/pase/<id>/llave { k, publicKey }: el celular de la persona pide, una sola vez, que el evento firme de quién es
// su llave (src/lib/qr-celular.ts). Con eso arma solo el QR de la puerta de dos firmas, también sin conexión.
// Contesta { certificate }. Sin la clave correcta, 404, sin decir si el pase existe. Repetir la misma llave vale siempre.
import { NextResponse, type NextRequest } from "next/server";
import { verifyAccessKey } from "@/server/evento/acceso.ts";
import { certifyPhone, type CertifyResult } from "@/server/presencia/puerta.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

const STATUS: Record<Extract<CertifyResult, { ok: false }>["error"], number> = { invalid: 400, no_gate: 409, too_many: 409 };

export async function POST(request: NextRequest, { params }: { params: Promise<{ passId: string }> }) {
  const { passId } = await params;
  const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  // Un cuerpo que no es un objeto no trae la clave.
  const body = (await request.json().catch(() => null)) as { k?: unknown; publicKey?: unknown } | null;
  if (!(await verifyAccessKey(passId, body?.k))) return answer({ error: "not_found" }, 404);
  const view = await getRepo().getPassView(passId);
  if (!view || view.pass.status === "pending") return answer({ error: "not_found" }, 404);
  const result = await certifyPhone(view, body?.publicKey);
  return result.ok ? answer({ certificate: result.certificate }) : answer({ error: result.error }, STATUS[result.error]);
}
