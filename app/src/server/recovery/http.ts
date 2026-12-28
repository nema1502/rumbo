import { after, type NextRequest } from "next/server";
import { EMAIL_MAX, isEmailShaped } from "../../lib/correo.ts";
import { clientKey, limiter } from "../limites.ts";
import { getMailer } from "../mailer.ts";
import { ORGANIZER_COOKIE, resolveOrganizerSession, sessionIdOf } from "../organizador.ts";
import { hasPasskey, passkeyOrigin } from "../passkeys/config.ts";
import { readJsonText } from "../pedido.ts";
import { pollarPerson } from "../pollar-persona.ts";
import { getRepo, normalizeEmail } from "../repo.ts";
import { confirmEmail, recipientKey, requestRecovery, sendConfirmation, startRecovery } from "./service.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const reply = (status = 200, data = {}) => Response.json({ ok: status === 200, ...data }, {
  status, headers: { "Cache-Control": "no-store" },
});

type Action = "bind" | "request" | "confirm" | "start";
export async function recoveryPost(request: NextRequest, action: Action): Promise<Response> {
  const origin = passkeyOrigin();
  if (!origin) return reply(404);
  if (request.headers.get("origin") !== origin) return reply(403);
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") return reply(415);
  const mailer = getMailer();
  if (mailer.kind !== "resend") return reply(503);
  try {
    const attempts = limiter(`recovery-${action}`, {
      windowMs: 10 * MINUTE, perKey: 30, global: 500, lockMs: 10 * MINUTE, maxLockMs: HOUR, forgetMs: HOUR,
    });
    if (await attempts.take(clientKey(request.headers))) return reply(action === "request" ? 200 : 429);
    if (action === "confirm" || action === "start") {
      const token = await readJsonText(request, "token", 44);
      if (action === "confirm") {
        const cookie = request.cookies.get(ORGANIZER_COOKIE)?.value;
        if (!cookie || cookie.length > 64) return reply(400);
        return reply(await confirmEmail(token, sessionIdOf(cookie)) ? 200 : 400);
      }
      const result = await startRecovery(mailer, token);
      return result ? reply(200, result) : reply(400);
    }
    const raw = await readJsonText(request, "email", EMAIL_MAX + 1);
    const email = normalizeEmail(raw);
    if (!isEmailShaped(email) || email !== raw.toLowerCase() || /[\p{Cc}\p{Cf},;<>]/u.test(email)) {
      return reply(action === "request" ? 200 : 400);
    }
    const addresses = limiter(`recovery-${action}-email`, {
      windowMs: 24 * HOUR, perKey: 3, global: 5000, lockMs: 24 * HOUR, maxLockMs: 24 * HOUR, forgetMs: 48 * HOUR,
    });
    if (action === "request") {
      // Ni el tiempo del proveedor ni sus errores revelan si existe la cuenta.
      const deliver = async () => {
        try {
          if (!await addresses.take(recipientKey(email))) await requestRecovery(mailer, origin, email);
        } catch {
          console.warn("[recuperación] No se pudo procesar el pedido.");
        }
      };
      if (process.env.NODE_ENV !== "production" && globalThis.__rumboMailer) await deliver();
      else after(deliver);
      return reply();
    }
    const access = await resolveOrganizerSession(getRepo(), request.cookies.get(ORGANIZER_COOKIE)?.value);
    if (!access || !await hasPasskey(access.organizer.id)) return reply(401);
    const age = Date.now() - Date.parse(access.session.createdAt);
    if (!(age >= 0 && age < 5 * MINUTE)) return reply(401);
    if (!access.organizer.publicKey.startsWith("passkey:")) {
      // No cambiar qué credenciales aparecen en una cuenta migrada.
      const person = await pollarPerson(access.organizer.publicKey);
      if (person.kind !== "confirmed" || person.email !== email) return reply(403);
    }
    if (await addresses.take(recipientKey(email))) return reply(429);
    return reply(await sendConfirmation(mailer, origin, access.session, email) ? 200 : 400);
  } catch {
    return reply(503);
  }
}
