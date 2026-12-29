import type { NextRequest } from "next/server";
import { z } from "zod";
import { decodeCharacter } from "@/components/scene/person/character.ts";
import { isValidPassId } from "@/lib/qr-codec.ts";
import { afterReply } from "@/server/after-reply.ts";
import { isAccessKeyShaped } from "@/server/evento/acceso.ts";
import { describeForLog } from "@/server/log.ts";
import { organizerFromRequest } from "@/server/organizador.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { carryToAccount, saveAccountCharacter, savePassCharacter } from "@/server/personaje.ts";

const code = z.string().refine((value) => decodeCharacter(value) !== null).nullable();
const body = z.union([
  z.object({ code }).strict(),
  z.object({ code, passId: z.string().refine(isValidPassId), key: z.string().refine(isAccessKeyShaped) }).strict(),
]);
const reply = (status: number) => Response.json({ ok: status === 200 }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Con su cuenta abierta, lo que armó en la credencial llega a la cuenta. En la credencial ya quedó: si esto falla, no se le dice que no se
 * guardó, y va después de contestar porque Pollar puede tardar cinco segundos en decir de quién es la cuenta.
 */
async function carry(request: NextRequest, passId: string): Promise<void> {
  try {
    const organizer = await organizerFromRequest(request);
    if (organizer) await carryToAccount(organizer, passId);
  } catch (error) {
    console.warn(`[personaje] Quedó en la credencial y no llegó a la cuenta: ${describeForLog(error)}`);
  }
}

export async function POST(request: NextRequest) {
  if (!fromOwnSite(request)) return reply(403);
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return reply(400);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply(400);
  const data = parsed.data;
  try {
    if ("passId" in data) {
      if (!(await savePassCharacter(data.passId, data.key, data.code))) return reply(404);
      afterReply(() => carry(request, data.passId));
      return reply(200);
    }
    const organizer = await organizerFromRequest(request);
    if (!organizer) return reply(401);
    await saveAccountCharacter(organizer, data.code);
    return reply(200);
  } catch {
    return reply(500);
  }
}
