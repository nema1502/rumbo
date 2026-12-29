// GET /api/insignia/<contrato>/<número>: la ficha de una insignia, con la forma que pide SEP-50. Es la dirección que devuelve token_uri y la
// que leen las billeteras, desde cualquier sitio. No dice quién es la persona.
import { NextResponse, type NextRequest } from "next/server";
import { formatDate, makeT } from "@/i18n/index.ts";
import { langFromBrowser } from "@/i18n/types.ts";
import { badgePath } from "@/lib/insignia.ts";
import { baseUrl } from "@/server/env.ts";
import { publicBadge } from "@/server/insignia/insignia.ts";
import { describeForLog } from "@/server/log.ts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ contract: string; id: string }> };
const OPEN = { "Access-Control-Allow-Origin": "*", Vary: "Accept-Language" };

export async function GET(request: NextRequest, { params }: Context) {
  const { contract, id } = await params;
  const lang = langFromBrowser(request.headers.get("accept-language"));
  const t = makeT(lang);
  let badge;
  try {
    badge = await publicBadge(contract, id);
  } catch (error) {
    console.warn(`[insignia] No se pudo leer ${contract}/${id}: ${describeForLog(error)}`);
    return NextResponse.json({ error: "network" }, { status: 503, headers: { ...OPEN, "Cache-Control": "no-store" } });
  }
  if (!badge) return NextResponse.json({ error: "not_found" }, { status: 404, headers: { ...OPEN, "Cache-Control": "no-store" } });

  const { event, number, arrival } = badge;
  // De un evento que entra solo por lista no se dice nada: ni cuál, ni qué día, ni en qué lugar llegó
  const day = event && formatDate(lang, arrival?.at ?? badge.givenAt, event.timezone, { day: "numeric", month: "long", year: "numeric" });
  const traits: [string, string | number | null | undefined][] = [
    [t("insignia.ficha.evento"), event?.name],
    [t("insignia.ficha.lugar"), event?.place],
    [t("insignia.ficha.dia"), day],
    [t("insignia.ficha.llegada"), arrival?.place],
  ];
  return NextResponse.json(
    {
      // Sin número: la medalla lleva el de llegada, y el de la insignia ya lo muestra la billetera
      name: event?.name ?? "Rumbo",
      description: event && day ? t("insignia.ficha.descripcion", { evento: event.name, dia: day }) : t("insignia.ficha.sinEvento"),
      image: `${baseUrl()}/api/insignia/${contract}/${number}/imagen`,
      external_url: `${baseUrl()}${badgePath(contract, number)}`,
      attributes: traits.filter(([, value]) => value !== null && value !== undefined && value !== "").map(([trait_type, value]) => ({ trait_type, value })),
    },
    { headers: { ...OPEN, "Cache-Control": "public, max-age=300" } },
  );
}
