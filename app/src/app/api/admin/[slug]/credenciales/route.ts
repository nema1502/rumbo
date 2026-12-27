// GET /api/admin/<evento>/credenciales: la hoja para imprimir credenciales desde el navegador, todas (las
// emitidas) o solo las elegidas con ?ids=<pase,pase>. Como el CSV de quien organiza: pide la clave del panel
// y responde en el idioma de la cookie o de ?lang=. Reusa renderCredentialSvg (credencial-svg.ts).
// Solo lee la base: loadCredentialUnchecked consulta la cadena por cada pase que todavía no entró, y para
// una hoja de gafetes eso es una red a la vez por persona; los estados quedan como están en el espejo.
import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LANG, LANG_COOKIE, LANG_QUERY, isLang } from "@/i18n/index.ts";
import { buildLiveGrant, buildPrintedPayload } from "@/server/qr.ts";
import { getEventQrKeys } from "@/server/qr-keys.ts";
import { getRepo, type Pass, type EventRecord, type PassView, type Repo } from "@/server/repo.ts";
import { authorizePanelRequest } from "@/server/panel-sesion.ts";
import { benefitState, type CredentialBenefit, type CredentialView } from "@/server/evento/credencial.ts";
import { renderCredentialSheet } from "@/server/evento/credencial-svg.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ slug: string }> };

/**
 * Las credenciales de unos pases, tal como están en la base: los estados del espejo (benefitState), sin
 * confirmar nada con la cadena, y el QR de la credencial impresa que firma el escáner.
 */
async function credencialesDeBase(repo: Repo, event: EventRecord, passes: Pass[]): Promise<CredentialView[]> {
  const activos = passes.filter((p) => p.status !== "pending");
  if (activos.length === 0) return [];
  const qrKeys = await getEventQrKeys(event.id);
  const vistas = await Promise.all(activos.map((p) => repo.getPassView(p.id)));
  const vistasDeVerdad = vistas.filter((v): v is PassView => v !== null);
  const emitidas = vistasDeVerdad.length;

  return Promise.all(
    vistasDeVerdad.map(async (view) => {
      const [checkIns, redemptions, team] = await Promise.all([
        repo.listCheckInsForPass(view.pass.id),
        repo.listRedemptionsForPass(view.pass.id),
        repo.getPassTeam(view.pass.id),
      ]);
      const paid = view.ticketType.priceUsdc > 0;
      const redeemedIds = new Set(redemptions.map((r) => r.benefitId));
      const benefits: CredentialBenefit[] = view.benefits.map((b) => {
        const redeemed = redeemedIds.has(b.id);
        return { id: b.id, name: b.name, kind: b.kind, state: benefitState(b, redeemed, paid), redeemed, inDraw: false };
      });
      const number = view.pass.chainNumber !== null && view.pass.chainNumber > 0 ? view.pass.chainNumber : null;
      return {
        pass: view.pass,
        person: view.person,
        event: view.event,
        ticketType: view.ticketType,
        kind: view.ticketType.credentialKind,
        team: team?.name ?? null,
        number,
        total: event.capacity ?? Math.max(emitidas, number ?? 0, 1),
        paid,
        checkedIn: view.pass.status === "checked_in" || checkIns.length > 0,
        benefits,
        qrPayload: buildPrintedPayload(view.pass.id, qrKeys),
        live: buildLiveGrant(view.pass.id, qrKeys),
        chainChecked: false,
      };
    }),
  );
}

export async function GET(request: NextRequest, { params }: Context) {
  const { slug } = await params;
  const auth = await authorizePanelRequest(request, slug);
  if (auth.response) return auth.response;

  const fromQuery = request.nextUrl.searchParams.get(LANG_QUERY);
  const fromCookie = request.cookies.get(LANG_COOKIE)?.value;
  const lang = isLang(fromQuery) ? fromQuery : isLang(fromCookie) ? fromCookie : DEFAULT_LANG;

  const repo = getRepo();
  const idsRaw = request.nextUrl.searchParams.get("ids");
  let vistas: CredentialView[];
  if (idsRaw === null) {
    vistas = await credencialesDeBase(repo, auth.event, await repo.listPasses(auth.event.id));
  } else {
    // Las elegidas: en el orden pedido, sin repetidas. Lo que no es un pase de este evento (o está pendiente)
    // se ignora: la hoja imprime lo que hay.
    const ids = [...new Set(idsRaw.split(",").map((id) => id.trim()).filter(Boolean))];
    const passes = await Promise.all(ids.map((id) => repo.getPass(id)));
    vistas = await credencialesDeBase(repo, auth.event, passes.filter((p): p is Pass => p?.eventId === auth.event.id));
  }

  return new NextResponse(renderCredentialSheet(vistas, lang), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
