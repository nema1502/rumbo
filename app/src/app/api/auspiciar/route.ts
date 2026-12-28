// El juego de /auspiciar (server/presencia/celular/juego.ts): quien juega pone 5 USDC de prueba con una llave que está en su celular.
//   GET   { deal }  el trato, para dibujar la primera pantalla. Null si no hay evento de práctica: entonces no se ofrece
//   POST  { account, proof, reader, action, ... }  un paso, con la prueba de que esa cuenta es de quien pide. Las acciones:
//           look      cómo va su juego, sin tocar nada
//           start     empieza, o sigue el que estaba a medias. Contesta qué falta firmar (`sign`)
//           sign      { signed }  lo que firmó el celular: se manda, y contesta lo que sigue
//           read      { reads }   lo que leyó, con la firma de su celular. Contesta cuando la red lo contó
//           cheat     alguien quiere sumar a una persona sin ese celular
//           finish    termina, y lo que sobra vuelve a su cuenta
//         Contesta siempre GameAnswer (lib/sponsor/types.ts). Si algo falló, `error` dice qué, y `state` cómo quedó.
import { NextResponse, type NextRequest } from "next/server";
import type { GameAction, GameCaller, GameError } from "@/lib/sponsor/types.ts";
import { clientKey } from "@/server/limites.ts";
import { gameDeal, play } from "@/server/presencia/celular/juego.ts";

export const dynamic = "force-dynamic";
// Mandar una transacción y esperar que la red la confirme tarda unos segundos, y varias, más.
export const maxDuration = 300;

const NO_STORE = { "Cache-Control": "no-store" };
const STATUS: Record<GameError, number> = { bad_request: 400, signature: 403, not_read: 409, busy: 409, closed: 404, too_many: 429, full_today: 429, usdc: 502, network: 502 };

export async function GET() {
  return NextResponse.json({ deal: await gameDeal() }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as (GameAction & Partial<GameCaller>) | null;
  if (!body || typeof body !== "object" || typeof body.action !== "string") return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  const answer = await play(body, body, clientKey(request.headers));
  return NextResponse.json(answer, { status: answer.error ? STATUS[answer.error] : 200, headers: NO_STORE });
}
