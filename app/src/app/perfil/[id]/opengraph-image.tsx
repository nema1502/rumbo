// La imagen que sale cuando se pega en WhatsApp o en un grupo el enlace de un perfil (components/perfil/share-picture.tsx): la persona como se
// la ve en su página. Con el perfil apagado contesta 404, como su página, y no se guarda en ningún lado: si no, seguiría saliendo.
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { PROFILE_HOUR, profileLook } from "@/components/perfil/PublicAlbum.tsx";
import { sharePicture } from "@/components/perfil/share-picture.tsx";
import { ShareLogo } from "@/components/world/cover/ShareLogo.tsx";
import { SHARE_SIZE } from "@/components/world/cover/share-image.tsx";
import { ogFonts } from "@/lib/og/fonts.ts";
import { readPublic } from "@/server/perfil/service.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
export const alt = "Su figura en grande, de noche, con su nombre";
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await readPublic(getRepo(), id).catch(() => null);
  if (!profile) notFound();
  const picture = sharePicture({ profile, look: profileLook(profile), hour: PROFILE_HOUR, logo: <ShareLogo /> });
  return new ImageResponse(picture, { ...size, fonts: await ogFonts(), headers: { "Cache-Control": "no-store" } });
}
