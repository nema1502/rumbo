// GET /api/vivo/<evento>/dia   a qué hora pasó cada cosa en el evento, para repetir el día en un minuto. La abre lo mismo
// que abre la pantalla en vivo: el panel, o el enlace del proyector (?pantalla=). Solo horas: ni nombres, ni códigos de
// credencial, ni la hora de ningún voto (src/server/vivo/dia.ts).
import { NextResponse, type NextRequest } from "next/server";
import { authorizeScreenRequest } from "@/server/vivo/acceso.ts";
import { dayFor } from "@/server/vivo/compartida.ts";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const auth = await authorizeScreenRequest(request, (await params).slug);
  if (auth.response) return auth.response;
  return NextResponse.json(await dayFor(auth.viewer, auth.event), { headers: { "Cache-Control": "no-store" } });
}
