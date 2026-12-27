// Quién pide, en las rutas de la caja: el stand de ese código de puesto, con su evento, o la respuesta que hay que dar.
import { NextResponse, type NextRequest } from "next/server";
import type { EventRecord } from "../repo.ts";
import { authorizeStandCode, getStand, type Stand } from "../stands.ts";

type StandRequest = { response: NextResponse; stand?: undefined; event?: undefined } | { response?: undefined; stand: Stand; event: EventRecord };

/** El código de la puerta o de una mesa no abre una caja. Los equivocados se cuentan con el freno de siempre. */
export async function standOfRequest(request: NextRequest, code: string): Promise<StandRequest> {
  const auth = await authorizeStandCode(decodeURIComponent(code), request.headers);
  if (!auth.ok) {
    return {
      response:
        auth.reason === "blocked"
          ? NextResponse.json({ error: "too_many_attempts" }, { status: 429, headers: { "Retry-After": String(auth.retryAfterSeconds) } })
          : NextResponse.json({ error: "wrong_code" }, { status: 401 }),
    };
  }
  const stand = await getStand(auth.stand.id);
  if (!stand) return { response: NextResponse.json({ error: "wrong_code" }, { status: 401 }) };
  return { stand, event: auth.access.event };
}
