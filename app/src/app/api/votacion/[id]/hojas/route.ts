// GET /api/votacion/<id>/hojas: { leaves, root }, los compromisos de quienes se anotaron, en orden y en texto decimal,
// y la raíz del árbol que arman. Con eso el navegador hace su prueba y cualquiera comprueba la lista. Se pide entera y
// sin decir cuál es la propia: pedir solo una parte delataría a quien vota.
import { NextResponse, type NextRequest } from "next/server";
import { describeForLog } from "@/server/log.ts";
import { ballotLeaves } from "@/server/voto/lectura.ts";
import { findBallot } from "@/server/voto/votacion.ts";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ballot = await findBallot(id);
  if (!ballot) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  try {
    return NextResponse.json(await ballotLeaves(ballot), { headers: NO_STORE });
  } catch (error) {
    console.warn(`[votacion] No se pudo leer la lista de la votación ${id}: ${describeForLog(error)}`);
    return NextResponse.json({ error: "network" }, { status: 502, headers: NO_STORE });
  }
}
