import { NextResponse, type NextRequest } from "next/server";
import { clientKey, limiter, organizerSessionAttempts } from "../limites.ts";
import { ORGANIZER_COOKIE, setOrganizerCookie } from "../organizador.ts";
import { clearPanelCookies } from "../panel-sesion.ts";
import { passkeyOrigin } from "./config.ts";
import { actions, begin, finish, TTL, type Ceremony } from "./service.ts";

function failure(status: number) {
  return NextResponse.json({ ok: false }, { status });
}

async function readBody(request: NextRequest): Promise<Ceremony> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Falta el cuerpo");
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 65_536) {
      await reader.cancel();
      throw new Error("Respuesta demasiado larga");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

export async function handle(request: NextRequest, step: "options" | "finish") {
  const origin = passkeyOrigin();
  if (!origin) return failure(503);
  if (request.headers.get("origin") !== origin || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return failure(403);
  const secure = origin.startsWith("https:");
  const cookie = secure ? "__Host-rumbo.passkey" : "rumbo.passkey";
  const attrs = { path: "/", httpOnly: true, secure, sameSite: "strict" as const };
  const ip = clientKey(request.headers);
  const attempts = limiter(`passkey-${step}`, {
    windowMs: 600_000, perKey: 120, global: 2400, lockMs: 600_000, maxLockMs: 3600_000, forgetMs: 3600_000,
  });
  if (await attempts.take(ip)) return failure(429);
  try {
    const body = await readBody(request);
    if (!actions.includes(body?.action)) return failure(400);
    const token = request.cookies.get(ORGANIZER_COOKIE)?.value ?? "";
    if (step === "options") {
      const { options, browser } = await begin(origin, token, body);
      const response = NextResponse.json({ options });
      response.cookies.set(cookie, browser, { ...attrs, maxAge: TTL / 1000 });
      return response;
    }
    const browser = request.cookies.get(cookie)?.value;
    if (!browser) return failure(401);
    const sessions = organizerSessionAttempts();
    if (body.action !== "cancel" && await sessions.blockedFor(ip)) return failure(429);
    const fresh = await finish(origin, token, browser, body);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(cookie, "", { ...attrs, maxAge: 0 });
    if (fresh) {
      await sessions.note(ip);
      if (token) clearPanelCookies(response, request);
      setOrganizerCookie(response, request, fresh);
    }
    return response;
  } catch {
    // Ni la prueba, ni el enlace de recuperación, ni la existencia de una cuenta llegan al registro o al cliente.
    return failure(401);
  }
}
