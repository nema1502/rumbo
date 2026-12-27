// POST /api/pase/<pase>/llave { k, publicKey }: certifica la llave que nació en el celular de quien asiste, para que ese
// celular pueda firmar "estoy acá" en un evento con la puerta de dos firmas. publicKey va en base64url. Contesta
// { certificate }, y repetir la misma llave devuelve el mismo. Errores:
//   404 not_found   la clave no es la de esa credencial, o la credencial no está activa
//   403 revoked     la credencial está dada de baja
//   409 no_gate     el evento no tiene esa puerta, o esa credencial entra como siempre (el jurado, el voluntariado)
//   409 too_many    ya hay cinco celulares con esa credencial
//   400 invalid     no es una llave      429 blocked   demasiados pedidos seguidos
import { NextResponse, type NextRequest } from "next/server";
import { verifyAccessKey } from "@/server/evento/acceso.ts";
import { phoneCertificateAttempts } from "@/server/limites.ts";
import { certifyPhone, type CertifyResult } from "@/server/presencia/puerta.ts";
import { getRepo } from "@/server/repo.ts";

import { revoked } from "../revoked.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ passId: string }> };
const NO_STORE = { "Cache-Control": "no-store" };
const STATUS: Record<Exclude<CertifyResult, { ok: true }>["error"], number> = { invalid: 400, no_gate: 409, too_many: 409 };

export async function POST(request: NextRequest, { params }: Context) {
  const { passId } = await params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const view = (await verifyAccessKey(passId, body?.k)) ? await getRepo().getPassView(passId) : null;
  if (!view || view.pass.status === "pending") return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  if (view.pass.revokedAt) return revoked();
  const wait = await phoneCertificateAttempts().take(passId);
  if (wait > 0) return NextResponse.json({ error: "blocked" }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(Math.ceil(wait / 1000)) } });
  const result = await certifyPhone(view, body?.publicKey);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: STATUS[result.error], headers: NO_STORE });
  return NextResponse.json({ certificate: result.certificate }, { headers: NO_STORE });
}
