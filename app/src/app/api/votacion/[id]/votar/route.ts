// POST /api/votacion/<id>/votar con { root, nullifierHash, choice, proof: { a, b, c } } y nada más: un voto.
// <id> es la dirección del contrato: un id de la votación podría ser distinto para cada persona, y decir quién vota.
// No pide credencial ni sesión, y esta ruta no lee ninguna cabecera, ni las cookies ni la IP: no hay con qué saber
// quién vota. El navegador lo manda sin cookies (credentials: "omit") y sin decir de qué página sale.
// Contesta { txHash, explorerUrl } o { error }: 400 invalid; 409 already_voted, closed, too_few, stale_root (la lista
// cambió mucho desde que se armó la prueba: hay que armarla de nuevo); 503 busy (se puede volver a mandar igual).
import { NextResponse, type NextRequest } from "next/server";
import { findBallot } from "@/server/voto/votacion.ts";
import { relayVote, type VoteError } from "@/server/voto/votar.ts";

export const dynamic = "force-dynamic";
// El voto espera su lugar en la cola de la cuenta que paga, y después que la red lo confirme.
export const maxDuration = 300;

const NO_STORE = { "Cache-Control": "no-store" };
/** Un voto ocupa unos mil caracteres. */
const BODY_MAX = 4_000;
const STATUS: Record<VoteError, number> = { already_voted: 409, closed: 409, too_few: 409, stale_root: 409, invalid: 400, busy: 503 };
const failed = (error: VoteError) => NextResponse.json({ error }, { status: STATUS[error], headers: NO_STORE });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const ballot = await findBallot(id);
    if (!ballot) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
    const text = await request.text();
    let body: unknown = null;
    if (text.length <= BODY_MAX) {
      try {
        body = JSON.parse(text);
      } catch {
        /* no es un voto: lo contesta relayVote */
      }
    }
    const result = await relayVote(ballot, body);
    if (!result.ok) return failed(result.error);
    return NextResponse.json({ txHash: result.txHash, explorerUrl: result.explorerUrl }, { headers: NO_STORE });
  } catch {
    // Sin el detalle a propósito: un error de más arriba dejaría en el registro lo que traía el pedido.
    console.error("[votacion] Falló un pedido de voto");
    return failed("busy");
  }
}
