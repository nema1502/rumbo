// El auspicio que paga por persona, con el acceso del panel. Los dos contestan { state } (presencia/pozo-evento.ts,
// SponsorshipState), o { state: null } en el GET si el evento no tiene la puerta de dos firmas.
//   GET   lo que muestra la tarjeta, con los números leídos de la red
//   POST  { action: "open", perPerson: "1.5", maxPeople: 50, advance: "10" }  abre el pozo con una cuenta de prueba, o
//                                   sigue con el que quedó a medias. Los montos, en USDC. Tarda cerca de un minuto
//         { action: "authorize" | "retire" | "discard", key }  lo que lee ese celular cuenta, deja de contar, o se lo saca
//                                   de la espera sin autorizarlo
//         Errores: 400 amounts, bad_request   404 not_found   409 no_gate, no_pool, closed, organizer, busy
//                  429 blocked   502 usdc, network
import { NextResponse, type NextRequest } from "next/server";
import { sponsorshipActions } from "@/server/limites.ts";
import { recordPanelAction } from "@/server/panel.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { authorizeScanner, discardScanner, retireScanner, type ScannerResult } from "@/server/presencia/contar.ts";
import { countAfterReply, resumeCounting } from "@/server/presencia/despues.ts";
import { openEventPool, sponsorshipState, type OpenPoolResult } from "@/server/presencia/pozo-evento.ts";
import { getEventGate, getEventPool, isOpen } from "@/server/presencia/tablas.ts";
import type { EventActionKind } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ slug: string }> };
const NO_STORE = { "Cache-Control": "no-store" };

type Failure = Exclude<OpenPoolResult | ScannerResult, { ok: true }>["error"];
const STATUS: Record<Failure, number> = { amounts: 400, not_found: 404, no_gate: 409, no_pool: 409, closed: 409, organizer: 409, busy: 409, usdc: 502, network: 502 };
const DONE: Record<string, EventActionKind> = { open: "pool_opened", authorize: "scanner_authorized", retire: "scanner_retired", discard: "scanner_discarded" };
const PHONES: Record<string, (eventId: string, key: string) => Promise<ScannerResult>> = { authorize: authorizeScanner, retire: retireScanner, discard: discardScanner };

export async function GET(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  const state = await sponsorshipState(auth.event.id);
  if (state?.numbers) await resumeCounting(auth.event.id, state.numbers);
  return NextResponse.json({ state }, { headers: NO_STORE });
}

export async function POST(request: NextRequest, { params }: Context) {
  if (!fromOwnSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  const { event } = auth;
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const action = String(body.action);
  const key = typeof body.key === "string" ? body.key : "";
  if (!Object.hasOwn(DONE, action) || (action !== "open" && !key)) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  if (!(await getEventGate(event.id))?.contractId) return NextResponse.json({ error: "no_gate" }, { status: 409, headers: NO_STORE });
  const wait = await sponsorshipActions().take(event.id);
  if (wait > 0) return NextResponse.json({ error: "blocked" }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(Math.ceil(wait / 1000)) } });

  const alreadyOpen = action === "open" && isOpen(await getEventPool(event.id));
  const result = action === "open" ? await openEventPool(event, body) : await PHONES[action]!(event.id, key);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: STATUS[result.error], headers: NO_STORE });
  if (!alreadyOpen) await recordPanelAction(event, auth, DONE[action]!);
  countAfterReply(event.id);
  return NextResponse.json({ state: await sponsorshipState(event.id) }, { headers: NO_STORE });
}
