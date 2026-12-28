// GET /api/insignia/<contrato>/<número>/imagen: la imagen de una insignia, la que muestra una billetera. Es la dirección que da su ficha
// (../route.ts), y se lee desde cualquier sitio. Un cuadrado de 1024 que se tiene que reconocer a 64 píxeles: lo único que dice
// es lo que lleva grabado la medalla.
import { ImageResponse } from "next/og";
import { squareBadge } from "@/components/badge/picture.tsx";
import { publicFace } from "@/components/badge/public-face.ts";
import { publicBadge } from "@/server/insignia/insignia.ts";
import { describeForLog } from "@/server/log.ts";

export const dynamic = "force-dynamic";
const SIDE = 1024;
const OPEN = { "Access-Control-Allow-Origin": "*" };
const nothing = (status: number) => new Response(null, { status, headers: { ...OPEN, "Cache-Control": "no-store" } });

export async function GET(_: Request, { params }: { params: Promise<{ contract: string; id: string }> }) {
  const { contract, id } = await params;
  try {
    const badge = await publicBadge(contract, id);
    if (!badge) return nothing(404);
    const face = await publicFace(badge, { forImage: true });
    return new ImageResponse(squareBadge(face, SIDE), { width: SIDE, height: SIDE, headers: { ...OPEN, "Cache-Control": "public, max-age=3600" } });
  } catch (error) {
    console.warn(`[insignia] No se pudo dibujar la de ${contract}/${id}: ${describeForLog(error)}`);
    return nothing(503);
  }
}
