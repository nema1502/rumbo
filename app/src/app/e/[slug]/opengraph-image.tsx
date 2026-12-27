// La imagen que sale cuando se pega el enlace del evento en WhatsApp o en un grupo: el nombre, la fecha en su
// zona, el lugar, quién organiza y su isla (components/world/cover/share-image.tsx). Un borrador no tiene imagen, como no
// tiene página. Va en castellano: WhatsApp la pide sin cookie y sin el ?lang=en del enlace (src/lib/og/evento.ts).
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { Lockup } from "@/components/marca/Lockup.tsx";
import { SHARE_SIZE, shareImage } from "@/components/world/cover/share-image.tsx";
import { OG_COLORS, ogEventCard } from "@/lib/og/evento.ts";
import { eventCover, withEmbeddedLogo } from "@/server/evento/tapa.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
export const alt = "Rumbo";
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getRepo().getEventBySlug(slug);
  const card = ogEventCard(event);
  if (!event || !card) notFound();
  const cover = await eventCover(event);
  return new ImageResponse(shareImage({ card, cover: cover && (await withEmbeddedLogo(cover)), logo: <Lockup height={52} ink={OG_COLORS.texto} /> }), size);
}
