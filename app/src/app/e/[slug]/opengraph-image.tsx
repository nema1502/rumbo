// La imagen que sale cuando se pega el enlace del evento en WhatsApp o en un grupo: su mundo, su nombre y cuándo es
// (components/world/cover/share-image.tsx). Un borrador no tiene imagen, como no tiene página. Va en castellano: WhatsApp la pide
// sin cookie y sin el ?lang=en del enlace (src/lib/og/evento.ts).
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { ShareLogo } from "@/components/world/cover/ShareLogo.tsx";
import { SHARE_SIZE, shareImage } from "@/components/world/cover/share-image.tsx";
import { ogEventCard } from "@/lib/og/evento.ts";
import { ogFonts } from "@/lib/og/fonts.ts";
import { eventCover, freeEvents, withEmbeddedLogo } from "@/server/evento/tapa.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
export const alt = "La isla del evento, con su nombre, el día y la ciudad";
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getRepo().getEventBySlug(slug);
  const card = ogEventCard(event);
  if (!event || !card) notFound();
  const [cover, free, fonts] = await Promise.all([eventCover(event), freeEvents([event]), ogFonts()]);
  const image = shareImage({ card, cover: cover && (await withEmbeddedLogo(cover)), isFree: free.has(event.id), logo: <ShareLogo /> });
  return new ImageResponse(image, { ...size, fonts });
}
