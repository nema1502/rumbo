// Las votaciones del evento, con el acceso del panel.
//   GET   { available, ballots: [{ id, question, options, minEnrolled, status, createdAt, closedAt }] }, de la más nueva
//         a la más vieja. Los votos se leen aparte, en GET /api/votacion/<id>. available dice si acá se pueden abrir.
//   POST  { action: "create", question, options, minEnrolled }  abre una: crea su contrato, tarda unos segundos
//         { action: "close", ballotId }                         la cierra, y no se reabre
//         Los dos contestan { ballot } con la forma del GET. Errores:
//           400 question (de 3 a 140 letras), options (de 2 a 32, sin repetir), min_enrolled (de 10 a 1024)
//           404 not_found   409 not_available, not_published, too_many, busy   502 network
import { NextResponse, type NextRequest } from "next/server";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { isSolanaAddress } from "@/server/solana/index.ts";
import { getRepo } from "@/server/repo.ts";
import { canCreateBallots } from "@/server/voto/despliegue.ts";
import type { Ballot } from "@/server/voto/tabla.ts";
import { closeBallot, createBallot, eventBallots, type CloseBallotResult, type CreateBallotResult } from "@/server/voto/votacion.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ slug: string }> };
const NO_STORE = { "Cache-Control": "no-store" };

type Failure = Exclude<CreateBallotResult | CloseBallotResult, { ok: true }>["error"];
const STATUS: Record<Failure, number> = { question: 400, options: 400, min_enrolled: 400, not_found: 404, not_available: 409, not_published: 409, too_many: 409, busy: 409, network: 502 };

const view = ({ id, question, options, minEnrolled, status, createdAt, closedAt }: Ballot) => ({ id, question, options, minEnrolled, status, createdAt, closedAt });

export async function GET(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  const available = canCreateBallots() && !(await getRepo().listTicketTypes(auth.event.id))
    .some(type => isSolanaAddress(type.contractId ?? auth.event.contractId));
  return NextResponse.json({ available, ballots: (await eventBallots(auth.event.id)).map(view) }, { headers: NO_STORE });
}

export async function POST(request: NextRequest, { params }: Context) {
  if (!fromOwnSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  let result: CreateBallotResult | CloseBallotResult;
  if (body?.action === "create") result = await createBallot(getRepo(), auth.event, { question: body.question, options: body.options, minEnrolled: body.minEnrolled });
  else if (body?.action === "close" && typeof body.ballotId === "string") result = await closeBallot(auth.event, body.ballotId);
  else return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: STATUS[result.error], headers: NO_STORE });
  return NextResponse.json({ ballot: view(result.ballot) }, { headers: NO_STORE });
}
