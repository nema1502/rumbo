// Quién pide, en las rutas de la caja: el stand de ese código de puesto, con su evento, o la respuesta que hay que dar.
//
// Una feria entera sale a la red por el mismo wifi, y el freno de los códigos equivocados cuenta por conexión: alguien que
// prueba códigos al azar dejaría sin cobrar a todos los stands. Por eso una caja que ya abrió con su código lleva una
// ficha, y con ella no le toca el freno de los demás. La ficha vale solo para ese código: si se cambia, no abre nada.
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { TICKET_HEADER } from "../../lib/cobros/reglas.ts";
import { resolveStationCode } from "../panel.ts";
import { getEventQrKeys } from "../qr-keys.ts";
import type { EventRecord } from "../repo.ts";
import { authorizeStandCode, getStand, type Stand } from "../stands.ts";

type StandRequest = { response: NextResponse; stand?: undefined; event?: undefined } | { response?: undefined; stand: Stand; event: EventRecord };

/** La ficha de ese código. La hace el servidor al abrir la caja, con un secreto del evento que no sale de la base. */
export async function tillTicket(eventId: string, code: string): Promise<string> {
  const { credentialRoot } = await getEventQrKeys(eventId);
  return createHmac("sha256", credentialRoot).update(`rumbo.caja.${code}`, "utf8").digest("base64url");
}

/** El puesto de una caja que ya había abierto, o null si no trae una ficha que valga. */
async function alreadyOpen(code: string, ticket: string | null) {
  const access = ticket ? await resolveStationCode(code) : null;
  if (!access?.stand) return null;
  const expected = Buffer.from(await tillTicket(access.event.id, code));
  const given = Buffer.from(ticket ?? "");
  return expected.length === given.length && timingSafeEqual(expected, given) ? access : null;
}

/** El código de la puerta o de una mesa no abre una caja. Los equivocados se cuentan con el freno de siempre. */
export async function standOfRequest(request: NextRequest, rawCode: string): Promise<StandRequest> {
  const code = decodeURIComponent(rawCode);
  let access = await alreadyOpen(code, request.headers.get(TICKET_HEADER));
  if (!access) {
    const auth = await authorizeStandCode(code, request.headers);
    if (!auth.ok) {
      return {
        response:
          auth.reason === "blocked"
            ? NextResponse.json({ error: "too_many_attempts" }, { status: 429, headers: { "Retry-After": String(auth.retryAfterSeconds) } })
            : NextResponse.json({ error: "wrong_code" }, { status: 401 }),
      };
    }
    ({ access } = auth);
  }
  const stand = access.stand && (await getStand(access.stand.id));
  return stand ? { stand, event: access.event } : { response: NextResponse.json({ error: "wrong_code" }, { status: 401 }) };
}
