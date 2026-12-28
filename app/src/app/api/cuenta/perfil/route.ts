import type { NextRequest } from "next/server";
import { organizerFromRequest } from "@/server/organizador.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { disableProfile, saveProfile } from "@/server/perfil/service.ts";
import { getRepo } from "@/server/repo.ts";

function reply(status: number, href: string | null = null) {
  return Response.json(status === 200 ? { ok: true, href } : { ok: false }, {
    status, headers: { "Cache-Control": "no-store" },
  });
}

async function readInput(request: NextRequest): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 96 * 1024) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
}

async function change(request: NextRequest, disable: boolean) {
  if (!fromOwnSite(request)) return reply(403);
  try {
    const repo = getRepo();
    const owner = await organizerFromRequest(request, repo);
    if (!owner) return reply(401);
    // La cuenta la decide la sesión. La pestaña pudo quedar abierta antes de cambiar de cuenta.
    if (request.headers.get("x-rumbo-account") !== owner.id) return reply(403);
    if (disable) {
      const generation = await disableProfile(repo, owner);
      const response = reply(200);
      response.headers.set("x-rumbo-profile", generation);
      return response;
    }
    const input = await readInput(request).catch(() => null);
    if (!input) return reply(400);
    const href = await saveProfile(repo, owner, input, request.headers.get("x-rumbo-profile"));
    return href ? reply(200, href) : reply(400);
  } catch {
    return reply(503);
  }
}

export const PUT = (request: NextRequest) => change(request, false);
export const DELETE = (request: NextRequest) => change(request, true);
