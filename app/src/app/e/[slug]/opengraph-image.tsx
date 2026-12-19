// La imagen que sale cuando se pega el enlace del evento en WhatsApp o en un grupo: el nombre, la fecha en su
// zona, el lugar y quién organiza, sobre el bloque oscuro de la marca. Un borrador no tiene imagen, como no
// tiene página. Va en castellano: WhatsApp la pide sin cookie y sin el ?lang=en del enlace (src/lib/og/evento.ts).
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { OG_COLORS, ogEventCard } from "@/lib/og/evento.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
export const alt = "Rumbo";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** La brújula del logo (site/assets/logo.svg): anillo, aguja con la punta naranja girada 35 grados y el eje hueco. */
function Brujula() {
  return (
    <svg width="56" height="56" viewBox="0 0 64 64">
      <circle cx="32" cy="32" r="29" fill="none" stroke={OG_COLORS.texto} strokeWidth="4" opacity=".75" />
      <g transform="rotate(35 32 32)">
        <path d="M32 4 L41 32 L32 28 L23 32 Z" fill="#E8541E" />
        <path d="M32 60 L23 32 L32 36 L41 32 Z" fill={OG_COLORS.texto} opacity=".85" />
      </g>
      <circle cx="32" cy="32" r="4" fill="none" stroke={OG_COLORS.texto} strokeWidth="3" />
    </svg>
  );
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const card = ogEventCard(await getRepo().getEventBySlug(slug));
  if (!card) notFound();

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: OG_COLORS.fondo, color: OG_COLORS.texto }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40, fontWeight: 800 }}>
          <Brujula />
          <span>Rumbo</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: card.name.length > 40 ? 64 : 80, fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.02em" }}>{card.name}</div>
          <div style={{ display: "flex", fontSize: 36, color: OG_COLORS.acento, fontWeight: 700 }}>{`${card.date} · ${card.time}`}</div>
          <div style={{ display: "flex", fontSize: 32 }}>{card.where}</div>
        </div>
        <div style={{ display: "flex", fontSize: 28 }}>{card.organizer}</div>
      </div>
    ),
    size,
  );
}
