import type { NextRequest } from "next/server";
import { z } from "zod";
import { decodeCharacter } from "@/components/scene/person/look.ts";
import { isValidPassId } from "@/lib/qr-codec.ts";
import { isAccessKeyShaped } from "@/server/evento/acceso.ts";
import { organizerFromRequest } from "@/server/organizador.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { saveAccountCharacter, savePassCharacter } from "@/server/personaje.ts";

const code = z.string().refine((value) => decodeCharacter(value) !== null).nullable();
const body = z.union([
  z.object({ code }).strict(),
  z.object({ code, passId: z.string().refine(isValidPassId), key: z.string().refine(isAccessKeyShaped) }).strict(),
]);
const reply = (status: number) => Response.json({ ok: status === 200 }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  if (!fromOwnSite(request)) return reply(403);
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return reply(400);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply(400);
  const data = parsed.data;
  try {
    if ("passId" in data) return reply((await savePassCharacter(data.passId, data.key, data.code)) ? 200 : 404);
    const organizer = await organizerFromRequest(request);
    if (!organizer) return reply(401);
    await saveAccountCharacter(organizer, data.code);
    return reply(200);
  } catch {
    return reply(500);
  }
}
