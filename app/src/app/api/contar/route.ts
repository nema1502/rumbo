import type { NextRequest } from "next/server";
import { countInput, countPublic, ignoreCounts, limited } from "@/server/contar.ts";
import { originOfRequest } from "@/server/pedido.ts";

const empty = (status: number) => new Response(null, { status });

// No leer en memoria un cuerpo arbitrario, tampoco si viene sin Content-Length.
async function readCount(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(512);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > bytes.length) {
        void reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, length);
      length += value.length;
    }
    return JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)));
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const { headers } = request;
  const origin = headers.get("origin");
  const site = headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return empty(403);
  // Con no-referrer, algunos navegadores mandan Origin: null.
  if (!origin || (origin === "null" ? site !== "same-origin" : origin !== (originOfRequest(request) ?? request.nextUrl.origin))) return empty(403);
  if (ignoreCounts(headers)) return empty(204);
  if (limited(headers)) return empty(429);
  const parsed = countInput.safeParse(await readCount(request));
  if (!parsed.success) return empty(400);
  try {
    return empty(await countPublic(parsed.data));
  } catch {
    return empty(204);
  }
}
