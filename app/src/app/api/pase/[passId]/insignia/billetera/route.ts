// POST /api/pase/<pase>/insignia/billetera { k, wallet }: se lleva la insignia a la billetera de la persona. `wallet` es una cuenta de Stellar
// (G...) o el contrato de una billetera con passkey (C...). Es una sola vez: lo cuida el contrato. Contesta { badge }.
// Errores:
//   400 wallet      esa no es una billetera
//   404 not_found   la clave no es la de esa credencial, o todavía no tiene insignia
//   403 revoked     la credencial está dada de baja
//   409 moved       ya se la llevó        409 yours    esa cuenta ya es suya: no hace falta
//   429 blocked     demasiados pedidos seguidos      503 network   la red no contestó: se puede repetir
import { NextResponse, type NextRequest } from "next/server";
import { verifyAccessKey } from "@/server/evento/acceso.ts";
import { moveBadge, type MoveResult } from "@/server/insignia/insignia.ts";
import { badgeAttempts } from "@/server/limites.ts";
import { describeForLog } from "@/server/log.ts";
import { getRepo } from "@/server/repo.ts";
import { revoked } from "../../revoked.ts";

export const dynamic = "force-dynamic";
/** Una transacción, que con la red llena puede vencer y mandarse de nuevo. */
export const maxDuration = 300;

type Context = { params: Promise<{ passId: string }> };
const NO_STORE = { "Cache-Control": "no-store" };
const answer = (body: object, status = 200, headers = {}) => NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
const STATUS: Record<Extract<MoveResult, { ok: false }>["error"], number> = { wallet: 400, none: 404, moved: 409, yours: 409 };

export async function POST(request: NextRequest, { params }: Context) {
  const { passId } = await params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const view = (await verifyAccessKey(passId, body?.k)) ? await getRepo().getPassView(passId) : null;
  if (!view || view.pass.status === "pending") return answer({ error: "not_found" }, 404);
  if (view.pass.revokedAt) return revoked();
  const wait = await badgeAttempts().take(passId);
  if (wait > 0) return answer({ error: "blocked" }, 429, { "Retry-After": String(Math.ceil(wait / 1000)) });
  try {
    const result = await moveBadge(view, typeof body?.wallet === "string" ? body.wallet.trim() : null);
    if (!result.ok) return answer({ error: result.error === "none" ? "not_found" : result.error }, STATUS[result.error]);
    return answer({ badge: result.badge });
  } catch (error) {
    console.warn(`[insignia] No se pudo llevar la de ${passId} a su billetera: ${describeForLog(error)}`);
    return answer({ error: "network" }, 503);
  }
}
