// POST /api/pase/<pase>/insignia { k }: la insignia de haber estado, de esta credencial. La primera vez se la pide a la red, y tarda lo que
// tarda una transacción, o dos si es la primera del evento. Repetirlo devuelve la misma. Contesta { state: "ready", badge, isNew } o
// { state: "waiting" }, si la red todavía no tiene anotada la entrada. Errores:
//   404 not_found   la clave no es la de esa credencial, o acá no hay insignias
//   403 revoked     la credencial está dada de baja
//   409 outside     la puerta no la leyó
//   429 blocked     demasiados pedidos seguidos      503 network   la red no contestó: se puede repetir
import { NextResponse, type NextRequest } from "next/server";
import { verifyAccessKey } from "@/server/evento/acceso.ts";
import { giveBadge } from "@/server/insignia/insignia.ts";
import { badgeAttempts } from "@/server/limites.ts";
import { describeForLog } from "@/server/log.ts";
import { getRepo } from "@/server/repo.ts";
import { revoked } from "../revoked.ts";

export const dynamic = "force-dynamic";
/** Dos transacciones, y con la red llena cada una puede vencer y mandarse de nuevo. */
export const maxDuration = 300;

type Context = { params: Promise<{ passId: string }> };
const NO_STORE = { "Cache-Control": "no-store" };
const answer = (body: object, status = 200, headers = {}) => NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });

export async function POST(request: NextRequest, { params }: Context) {
  const { passId } = await params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const view = (await verifyAccessKey(passId, body?.k)) ? await getRepo().getPassView(passId) : null;
  if (!view || view.pass.status === "pending") return answer({ error: "not_found" }, 404);
  if (view.pass.revokedAt) return revoked();
  const wait = await badgeAttempts().take(passId);
  if (wait > 0) return answer({ error: "blocked" }, 429, { "Retry-After": String(Math.ceil(wait / 1000)) });
  try {
    const result = await giveBadge(view);
    if (result.state === "off") return answer({ error: "not_found" }, 404);
    if (result.state === "outside") return answer({ error: "outside" }, 409);
    return answer(result);
  } catch (error) {
    console.warn(`[insignia] No se pudo dar la de ${passId}: ${describeForLog(error)}`);
    return answer({ error: "network" }, 503);
  }
}
