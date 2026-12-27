// Las votaciones desde la credencial, con su clave (?k=). Sin la clave correcta, 404, como la credencial.
//   GET   { checkedIn, ballots: [{ id, question, status }] }, de la más nueva a la más vieja
//   POST  { ballotId, commitment }  anota a la persona de esta credencial. Contesta { index } o { error }:
//           409 not_checked_in   con pending: true, ya pasó por la puerta y falta que esa entrada llegue a la red
//           409 already_enrolled, closed, full   400 invalid, signature_invalid   404 not_found   429 blocked   503 busy
//           409 sign_required    la cuenta es de la persona (Pollar): vienen authEntry y validUntilLedger, su
//                                dispositivo firma authEntry (client.signAuthEntry) y se repite el pedido igual, con
//                                signedAuthEntry agregado
// El voto no pasa por acá: va a /api/votacion/<id>/votar, sin la credencial.
import { NextResponse, type NextRequest } from "next/server";
import { verifyAccessKey } from "@/server/evento/acceso.ts";
import { getRepo } from "@/server/repo.ts";
import { enrollInBallot, type EnrollResult } from "@/server/voto/anotar.ts";
import { eventBallots } from "@/server/voto/votacion.ts";

import { revoked } from "../revoked.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ passId: string }> };
const NO_STORE = { "Cache-Control": "no-store" };
const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });

const STATUS: Record<Exclude<EnrollResult, { ok: true }>["error"], number> = {
  not_checked_in: 409,
  already_enrolled: 409,
  closed: 409,
  full: 409,
  sign_required: 409,
  invalid: 400,
  signature_invalid: 400,
  not_found: 404,
  blocked: 429,
  busy: 503,
};

async function loadPass(request: NextRequest, { params }: Context) {
  const { passId } = await params;
  if (!(await verifyAccessKey(passId, request.nextUrl.searchParams.get("k")))) return null;
  return getRepo().getPass(passId);
}

export async function GET(request: NextRequest, context: Context) {
  const pass = await loadPass(request, context);
  if (!pass) return notFound();
  if (pass.revokedAt) return revoked();
  const ballots = (await eventBallots(pass.eventId)).map(({ id, question, status }) => ({ id, question, status }));
  return NextResponse.json({ checkedIn: pass.status === "checked_in", ballots }, { headers: NO_STORE });
}

export async function POST(request: NextRequest, context: Context) {
  const pass = await loadPass(request, context);
  if (!pass) return notFound();
  if (pass.revokedAt) return revoked();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "invalid" }, { status: 400, headers: NO_STORE });
  const result = await enrollInBallot(getRepo(), pass, { ballotId: body.ballotId, commitment: body.commitment, signedAuthEntry: body.signedAuthEntry });
  if (result.ok) return NextResponse.json({ index: result.index }, { headers: NO_STORE });
  const { ok: _ok, ...failure } = result;
  return NextResponse.json(failure, { status: STATUS[result.error], headers: NO_STORE });
}
