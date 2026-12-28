// Quien auspicia un evento de verdad, con el enlace que le mandó quien organiza (server/presencia/celular/invitacion.ts).
//   GET   { event, deal, state }  lo que muestra la página antes de que el celular pruebe quién es. 404 si el enlace no vale
//   POST  { account, proof, reader, action, ... }  un paso, con la prueba de que esa cuenta es de quien pide. Las acciones:
//           look      cómo va. Con el celular que auspicia, también los celulares de la puerta
//           start     toma el enlace, que es del primer celular que lo pide, y dice qué falta firmar (`sign`)
//           sign      { signed }  lo que firmó el celular: se manda, y contesta lo que sigue
//           phone     { key, counts }  pide firmar que ese celular de la puerta cuente, o deje de contar. Se manda con sign
//           close     después del cierre, que vuelva lo que sobró
//         Contesta siempre SponsorAnswer (lib/sponsor/types.ts). Si algo falló, `error` dice qué, y `state` cómo quedó.
import { NextResponse, type NextRequest } from "next/server";
import type { EventSponsorAction, SponsorCaller } from "@/lib/sponsor/types.ts";
import { invitation, invitationState, sponsorEvent } from "@/server/presencia/celular/invitacion.ts";
import { STATUS } from "@/server/presencia/celular/respuesta.ts";
import { countAfterReply } from "@/server/presencia/despues.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ token: string }> };
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_request: NextRequest, { params }: Context) {
  const invited = await invitation((await params).token);
  if (!invited) return NextResponse.json({ error: "closed" }, { status: 404, headers: NO_STORE });
  const { id, slug, name, startsAt, endsAt, timezone, place, organizerName } = invited.event;
  return NextResponse.json({ event: { id, slug, name, startsAt, endsAt, timezone, place, organizerName }, deal: invited.deal, state: await invitationState(invited) }, { headers: NO_STORE });
}

export async function POST(request: NextRequest, { params }: Context) {
  const { token } = await params;
  const body = (await request.json().catch(() => null)) as (EventSponsorAction & Partial<SponsorCaller>) | null;
  if (!body || typeof body !== "object" || typeof body.action !== "string") return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  const answer = await sponsorEvent(token, body, body);
  // Con la plata puesta o un celular recién autorizado, la gente que ya se leyó empieza a contar.
  if (body.action === "sign" && answer.state?.phase === "open") {
    const invited = await invitation(token);
    if (invited) countAfterReply(invited.event.id);
  }
  return NextResponse.json(answer, { status: answer.error ? STATUS[answer.error] : 200, headers: NO_STORE });
}
