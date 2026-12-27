// La imagen que sale cuando se pega el enlace del evento en WhatsApp o en un grupo: el nombre, la fecha en su
// zona, el lugar y quién organiza, sobre el bloque oscuro de la marca. Un borrador no tiene imagen, como no
// tiene página. Va en castellano: WhatsApp la pide sin cookie y sin el ?lang=en del enlace (src/lib/og/evento.ts).
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { Lockup } from "@/components/marca/Lockup.tsx";
import { OG_COLORS, ogEventCard } from "@/lib/og/evento.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
export const alt = "Rumbo";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const card = ogEventCard(await getRepo().getEventBySlug(slug));
  if (!card) notFound();

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: OG_COLORS.fondo, color: OG_COLORS.texto }}>
        <div style={{ display: "flex" }}>
          <Lockup height={76} ink={OG_COLORS.texto} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: card.name.length > 40 ? 64 : 80, fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.02em" }}>{card.name}</div>
          <div style={{ display: "flex", fontSize: 36, color: OG_COLORS.acento, fontWeight: 700 }}>{`${card.date}, ${card.time}`}</div>
          <div style={{ display: "flex", fontSize: 32 }}>{card.where}</div>
        </div>
        <div style={{ display: "flex", fontSize: 28 }}>{card.organizer}</div>
      </div>
    ),
    size,
  );
}
