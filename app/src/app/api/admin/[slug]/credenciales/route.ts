// GET /api/admin/<evento>/credenciales: la hoja para imprimir credenciales desde el navegador, todas (las
// emitidas) o solo las elegidas con ?ids=<pase,pase>. Como el CSV de quien organiza: pide la clave del panel
// y responde en el idioma de la cookie o de ?lang=. Reusa renderCredentialSvg (credencial-svg.ts).
// Solo lee la base: loadCredentialUnchecked consulta la cadena por cada pase que todavía no entró, y para
// una hoja de gafetes eso es una red a la vez por persona; los estados quedan como están en el espejo.
import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LANG, LANG_COOKIE, LANG_QUERY, isLang } from "@/i18n/index.ts";
import { buildLiveGrant, buildPrintedPayload } from "@/server/qr.ts";
import { getEventQrKeys } from "@/server/qr-keys.ts";
import { getRepo, type EventRecord, type Repo } from "@/server/repo.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { benefitState, type CredentialBenefit, type CredentialView } from "@/server/evento/credencial.ts";
import { credentialSheetParts } from "@/server/evento/credencial-svg.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ slug: string }> };

/**
 * Las credenciales de un evento, tal como están en la base: los estados del espejo (benefitState), sin confirmar
 * nada con la cadena, y el QR de la credencial impresa que firma el escáner. Con ids, solo esas, en ese orden y
 * sin repetidas. No salen las pendientes (todavía no existen) ni las dadas de baja (la puerta las rechaza).
 * Todo se lee por evento, en pocas consultas: con una por persona, imprimir justo antes de abrir la puerta le
 * ocupaba al escáner las conexiones a la base.
 */
async function credencialesDeBase(repo: Repo, event: EventRecord, ids: string[] | null): Promise<CredentialView[]> {
  const [todos, tipos, porPase, entradas, canjes, equipos, qrKeys] = await Promise.all([
    repo.listPassesWithPerson(event.id),
    repo.listTicketTypes(event.id),
    repo.listPassBenefitsByEvent(event.id),
    repo.listCheckIns(event.id),
    repo.listRedemptions(event.id),
    repo.listPassTeams(event.id),
    getEventQrKeys(event.id),
  ]);
  const tipoDe = new Map(tipos.map((tipo) => [tipo.id, tipo]));
  const entraron = new Set(entradas.map((e) => e.passId));
  const canjeados = new Set(canjes.map((r) => `${r.passId} ${r.benefitId}`));
  const equipoDe = new Map(equipos.map(({ passId, team }) => [passId, team.name]));
  // El "de N" cuenta todas las emitidas del evento, también cuando se imprimen unas pocas.
  const emitidas = todos.filter(({ pass }) => pass.status !== "pending").length;

  const imprimibles = new Map(todos.filter(({ pass }) => pass.status !== "pending" && !pass.revokedAt).map((fila) => [fila.pass.id, fila]));
  const elegidas = ids === null ? [...imprimibles.values()] : [...new Set(ids)].flatMap((id) => imprimibles.get(id) ?? []);

  return elegidas.flatMap(({ pass, person }): CredentialView[] => {
    const ticketType = tipoDe.get(pass.ticketTypeId);
    if (!ticketType) return [];
    const paid = ticketType.priceUsdc > 0;
    const benefits: CredentialBenefit[] = (porPase.get(pass.id) ?? []).map((b) => {
      const redeemed = canjeados.has(`${pass.id} ${b.id}`);
      return { id: b.id, name: b.name, kind: b.kind, station: b.station, state: benefitState(b, redeemed, paid), redeemed, inDraw: false };
    });
    const number = pass.chainNumber !== null && pass.chainNumber > 0 ? pass.chainNumber : null;
    return [
      {
        pass,
        person,
        event,
        ticketType,
        kind: ticketType.credentialKind,
        team: equipoDe.get(pass.id) ?? null,
        number,
        total: event.capacity ?? Math.max(emitidas, number ?? 0, 1),
        paid,
        checkedIn: pass.status === "checked_in" || entraron.has(pass.id),
        benefits,
        qrPayload: buildPrintedPayload(pass.id, qrKeys),
        live: buildLiveGrant(pass.id, qrKeys),
        chainChecked: false,
      },
    ];
  });
}

/** La hoja por partes: cada credencial pesa unos 25 KB y Vercel corta en 4,5 MB la respuesta que va entera. */
function porPartes(partes: Iterator<string>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    pull(controller) {
      const { value, done } = partes.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
  });
}

export async function GET(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;

  const fromQuery = request.nextUrl.searchParams.get(LANG_QUERY);
  const fromCookie = request.cookies.get(LANG_COOKIE)?.value;
  const lang = isLang(fromQuery) ? fromQuery : isLang(fromCookie) ? fromCookie : DEFAULT_LANG;

  // Las elegidas: en el orden pedido. Lo que no es un pase de este evento se ignora: la hoja imprime lo que hay.
  const idsRaw = request.nextUrl.searchParams.get("ids");
  const ids = idsRaw === null ? null : idsRaw.split(",").map((id) => id.trim()).filter(Boolean);
  const vistas = await credencialesDeBase(getRepo(), auth.event, ids);

  return new NextResponse(porPartes(credentialSheetParts(vistas, lang)), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
