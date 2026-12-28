// La imagen que sale cuando se pega en WhatsApp o en un grupo el enlace de una insignia (components/badge/share-badge.tsx). Va en
// castellano, como la de un evento: WhatsApp la pide sin decir en qué idioma se lee.
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { badgeDay, publicFace } from "@/components/badge/public-face.ts";
import { shareBadge } from "@/components/badge/share-badge.tsx";
import { ShareLogo } from "@/components/world/cover/ShareLogo.tsx";
import { SHARE_SIZE } from "@/components/world/cover/share-image.tsx";
import { makeT } from "@/i18n/index.ts";
import { ogFonts } from "@/lib/og/fonts.ts";
import { publicBadge } from "@/server/insignia/insignia.ts";
import { describeForLog } from "@/server/log.ts";

export const dynamic = "force-dynamic";
export const alt = "Una medalla de oro con la isla del evento adentro y el número de llegada";
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ contract: string; id: string }> }) {
  const { contract, id } = await params;
  let badge;
  try {
    badge = await publicBadge(contract, id);
  } catch (error) {
    // Sin poder comprobarla no hay imagen: quien la pidió la vuelve a pedir
    console.warn(`[insignia] No se pudo leer ${contract}/${id}: ${describeForLog(error)}`);
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (!badge) notFound();
  const t = makeT("es");
  const [face, fonts] = await Promise.all([publicFace(badge, { forImage: true }), ogFonts()]);
  const day = badgeDay("es", badge, { day: "numeric", month: "short", year: "numeric" });
  const facts = [day, face.number !== null && `${t("insignia.pagina.llegada")} ${face.number}`].filter((fact) => typeof fact === "string");
  const words = badge.event ? { lead: t("insignia.pagina.titulo"), name: badge.event.name } : { lead: "", name: t("insignia.pagina.sinEvento") };
  return new ImageResponse(shareBadge({ face, ...words, facts, logo: <ShareLogo /> }), { ...size, fonts });
}
