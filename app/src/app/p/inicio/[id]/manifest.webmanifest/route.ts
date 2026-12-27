// Solo un identificador aleatorio de esta instalación. No es una clave válida en el servidor.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) return new Response(null, { status: 404 });
  return Response.json({
    id: "/p/inicio/" + id,
    name: "Rumbo",
    short_name: "Rumbo",
    start_url: "/p/guardada#" + id,
    scope: "/p/",
    display: "standalone",
    icons: [
      ...[192, 512].map((n) => ({ src: `/scan/icono-${n}.png`, sizes: `${n}x${n}`, type: "image/png" })),
      // Android le da su forma a este, y a los otros los achica adentro de un marco blanco.
      { src: "/instalar/icono-lleno-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "no-store" } });
}
