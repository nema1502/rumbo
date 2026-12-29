// POST /api/pase/<pase>/insignia/borrar { k, confirm: true }: borra solo la insignia en custodia, no la entrada.
import { NextResponse, type NextRequest } from "next/server";
import { verifyAccessKey } from "@/server/evento/acceso.ts";
import { burnBadge } from "@/server/insignia/insignia.ts";
import { badgeAttempts } from "@/server/limites.ts";
import { describeForLog } from "@/server/log.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { getRepo } from "@/server/repo.ts";
import { revoked } from "../../revoked.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ passId: string }> };
const answer = (body: object, status = 200, headers = {}) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(request: NextRequest, { params }: Context) {
  if (!fromOwnSite(request)) return answer({ error: "origin" }, 403);
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return answer({ error: "confirm" }, 400);
  const { passId } = await params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.confirm !== true || Object.keys(body).some((key) => key !== "confirm" && key !== "k")) return answer({ error: "confirm" }, 400);
  const view = (await verifyAccessKey(passId, body.k)) ? await getRepo().getPassView(passId) : null;
  if (!view || view.pass.status === "pending") return answer({ error: "not_found" }, 404);
  if (view.pass.revokedAt) return revoked();
  const wait = await badgeAttempts().take(passId);
  if (wait > 0) return answer({ error: "blocked" }, 429, { "Retry-After": String(Math.ceil(wait / 1000)) });
  try {
    const result = await burnBadge(view, body.k);
    if (result === "revoked") return revoked();
    if (result === "none") return answer({ error: "not_found" }, 404);
    if (result !== "burned") return answer({ error: result }, 409);
    return answer({ ok: true });
  } catch (error) {
    console.warn(`[insignia] No se pudo borrar la de ${passId}: ${describeForLog(error)}`);
    return answer({ error: "network" }, 503);
  }
}
