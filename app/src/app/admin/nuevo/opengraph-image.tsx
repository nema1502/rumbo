// La imagen de rumbo/armar, que lleva a esta página: seis islas para elegir (components/world/cover/invite-image.tsx).
import { ImageResponse } from "next/og";
import { ShareLogo } from "@/components/world/cover/ShareLogo.tsx";
import { inviteImage } from "@/components/world/cover/invite-image.tsx";
import { SHARE_SIZE } from "@/components/world/cover/share-image.tsx";
import { ogFonts } from "@/lib/og/fonts.ts";

export const alt = "Seis islas alrededor de una brújula: elegí qué evento armar";
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(inviteImage({ logo: <ShareLogo /> }), { ...size, fonts: await ogFonts() });
}
