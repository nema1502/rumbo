// GET /api/votacion/<id>: lo público de una votación, para la tarjeta de la credencial, el panel y la página pública.
// <id> es el de la votación o la dirección de su contrato, que es lo que manda el celular de quien ya se anotó.
// Contesta { id, event: { slug, name }, question, options: [{ label, votes }], checkedIn, enrolled, voted, minEnrolled,
// status, contractId, explorerUrl, pollId, root }, leído del contrato con hasta tres segundos de demora. Mientras está
// abierta y hay votos, votes es null en cada opción: el resultado se dice al cerrar. 404 si no existe, 502 si la red no
// contesta y no hay nada leído antes.
import { NextResponse, type NextRequest } from "next/server";
import { getRepo } from "@/server/repo.ts";
import { explain } from "@/server/voto/contrato.ts";
import { publicBallot } from "@/server/voto/lectura.ts";
import { findBallot } from "@/server/voto/votacion.ts";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ballot = await findBallot(id);
  if (!ballot) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  try {
    const state = await publicBallot(getRepo(), ballot);
    if (!state) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
    return NextResponse.json(state, { headers: NO_STORE });
  } catch (error) {
    console.warn(`[votacion] No se pudo leer la votación ${id}: ${explain(error)}`);
    return NextResponse.json({ error: "network" }, { status: 502, headers: NO_STORE });
  }
}
