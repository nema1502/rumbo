// El auspicio que paga por persona, con el acceso del panel. Los dos contestan { state } (presencia/pozo-evento.ts,
// SponsorshipState), o { state: null } en el GET si el evento no tiene la puerta de dos firmas.
//   GET   lo que muestra la tarjeta, con los números leídos de la red
//   POST  { action: "open", perPerson: "1.5", maxPeople: 50, advance: "10" }  abre el pozo con una cuenta de prueba, o
//                                   sigue con el que quedó a medias. Los montos, en USDC. Tarda cerca de un minuto
//         { action: "authorize" | "retire" | "discard", key }  lo que lee ese celular cuenta, deja de contar, o se lo saca
//                                   de la espera sin autorizarlo
//         { action: "invite", perPerson, maxPeople, advance }  que la plata la ponga quien auspicia desde su celular: el enlace
//                                   para mandarle queda en state.invite. Repetirlo cambia los montos, hasta que alguien lo toma
//         { action: "uninvite" }    corta ese enlace, si la plata no está puesta
//         { action: "close" }       cierra el pozo de prueba: paga lo pendiente y devuelve el resto. 409 too_early si todavía no llegó la hora
//         Errores: 400 amounts, bad_request   404 not_found   409 no_gate, no_pool, closed, organizer, busy, invited (hay un enlace
//                  sin usar), taken (ya lo tomó un celular), sponsor (los celulares los autoriza quien auspicia, y nadie más)
//                  429 blocked   502 usdc, network
import { NextResponse, type NextRequest } from "next/server";
import { sponsorshipActions } from "@/server/limites.ts";
import { recordPanelAction } from "@/server/panel.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { fromOwnSite } from "@/server/pedido.ts";
import { cancelInvite, inviteSponsor, type InviteResult } from "@/server/presencia/celular/invitacion.ts";
import { closeTestPool, type CloseResult } from "@/server/presencia/cierre.ts";
import { authorizeScanner, discardScanner, retireScanner, type ScannerResult } from "@/server/presencia/contar.ts";
import { countAfterReply, resumeCounting } from "@/server/presencia/despues.ts";
import { openEventPool, sponsorshipState, type OpenPoolResult } from "@/server/presencia/pozo-evento.ts";
import { getEventGate, getEventPool, isOpen } from "@/server/presencia/tablas.ts";
import { getRepo, type EventActionKind, type EventRecord } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ slug: string }> };
const NO_STORE = { "Cache-Control": "no-store" };

type Failure = Exclude<OpenPoolResult | ScannerResult | InviteResult | CloseResult, { ok: true }>["error"];
const STATUS: Record<Failure, number> = { too_early: 409, amounts: 400, not_found: 404, no_gate: 409, no_pool: 409, closed: 409, organizer: 409, busy: 409, invited: 409, taken: 409, sponsor: 409, usdc: 502, network: 502 };
/** Lo que queda en el registro del panel. Invitar no mueve nada todavía. */
const DONE: Record<string, EventActionKind | null> = { open: "pool_opened", close: "pool_closed", authorize: "scanner_authorized", retire: "scanner_retired", discard: "scanner_discarded", invite: null, uninvite: null };
const PHONES: Record<string, (eventId: string, key: string) => Promise<ScannerResult>> = { authorize: authorizeScanner, retire: retireScanner, discard: discardScanner };
const SPONSOR: Record<string, (event: EventRecord, body: Record<string, unknown>) => Promise<OpenPoolResult | InviteResult>> = {
  open: (event, body) => openEventPool(event, body),
  invite: inviteSponsor,
  uninvite: (event) => cancelInvite(event.id),
};

export async function GET(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;
  const state = await sponsorshipState(auth.event.id);
  if (state?.numbers) resumeCounting(auth.event.id, state.numbers);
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
  if ((action === "close" && body.action !== "close") || !Object.hasOwn(DONE, action) || (Object.hasOwn(PHONES, action) && !key)) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  if (!(await getEventGate(event.id))?.contractId) return NextResponse.json({ error: "no_gate" }, { status: 409, headers: NO_STORE });
  const wait = await sponsorshipActions().take(event.id);
  if (wait > 0) return NextResponse.json({ error: "blocked" }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(Math.ceil(wait / 1000)) } });

  if (action === "close") {
    const result = await closeTestPool(event.id);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: STATUS[result.error], headers: NO_STORE });
    // Una sola vez por evento: quien toca Cerrar cuando ya estaba cerrado no fue quien lo cerró. Y si el primer pedido no llegó a saber que
    // había cerrado, lo anota el que lo confirma.
    if (!(await getRepo().hasEventAction(event.id, DONE.close!))) await recordPanelAction(event, auth, DONE.close!);
    return NextResponse.json({ state: result.state }, { headers: NO_STORE });
  }

  const alreadyOpen = action === "open" && isOpen(await getEventPool(event.id));
  const result = await (Object.hasOwn(PHONES, action) ? PHONES[action]!(event.id, key) : SPONSOR[action]!(event, body));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: STATUS[result.error], headers: NO_STORE });
  const done = DONE[action];
  if (!alreadyOpen && done) await recordPanelAction(event, auth, done);
  countAfterReply(event.id);
  return NextResponse.json({ state: await sponsorshipState(event.id) }, { headers: NO_STORE });
}
