// GET /api/logo/<id>.png: el logo que un evento puso en su bandera. No pide nada para verlo, como la página del evento.
// Lo subió quien organiza y se sirve desde nuestro dominio: sale siempre como imagen, nunca como algo que se pueda abrir.
import { LOGO_TYPES } from "@/server/world/logo.ts";
import { findLogo } from "@/server/world/tables.ts";

export const dynamic = "force-dynamic";

/**
 * El id sale de la imagen: otro logo tiene otra dirección, así que el navegador se guarda esta para siempre. Los servidores
 * de la plataforma, una hora: una sala entera que abre el evento no se lo pide a la base de a una persona, y el que se saca
 * deja de verse enseguida.
 */
const CACHE = "public, max-age=31536000, s-maxage=3600, immutable";

type Context = { params: Promise<{ file: string }> };

export async function GET(_request: Request, { params }: Context) {
  const logo = await findLogo((await params).file);
  if (!logo) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(logo.bytes, {
    headers: {
      "Content-Type": LOGO_TYPES[logo.type],
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": CACHE,
    },
  });
}
