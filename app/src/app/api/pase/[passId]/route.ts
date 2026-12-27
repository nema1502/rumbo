// GET /api/pase/<id>?k=<clave>: la credencial como datos (el estado, lo que le toca y el contenido de los QR).
// Sin la clave correcta, 404, sin decir si el pase existe. Con fuente=base (la consulta que la credencial abierta
// repite cada minuto) lee solo la base, sin preguntarle nada a la cadena. Con guia=1, que lo pide solo la credencial del
// evento de muestra, trae además por dónde va en la guía.
import { NextResponse, type NextRequest } from "next/server";
import { loadCredential } from "@/server/evento/credencial.ts";
import { sampleGuide } from "@/server/presencia/muestra.ts";

import { revoked } from "./revoked.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ passId: string }>;

export async function GET(request: NextRequest, { params }: { params: Params }) {
  const { passId } = await params;
  const { searchParams } = request.nextUrl;
  const view = await loadCredential(passId, searchParams.get("k"), { chain: searchParams.get("fuente") !== "base" });
  if (!view) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if ("revoked" in view) return revoked();

  const guide = searchParams.get("guia") === "1" && view.live.gate ? await sampleGuide(view) : null;
  return NextResponse.json(
    {
      passId: view.pass.id,
      event: { slug: view.event.slug, name: view.event.name, startsAt: view.event.startsAt, timezone: view.event.timezone, place: view.event.place, venue: view.event.venue },
      person: { name: view.person.name },
      ticketType: { id: view.ticketType.id, name: view.ticketType.name, priceUsdc: view.ticketType.priceUsdc },
      number: view.number,
      total: view.total,
      paid: view.paid,
      checkedIn: view.checkedIn,
      arrival: view.arrival,
      benefits: view.benefits.map((b) => ({ id: b.id, name: b.name, station: b.station, kind: b.kind, state: b.state, redeemed: b.redeemed, inDraw: b.inDraw, place: b.place })),
      // El QR fijo de la credencial impresa, y lo que el celular necesita para armar el que rota cada 20 segundos.
      qr: view.qrPayload,
      live: view.live,
      ...(view.visit ? { visit: view.visit } : {}),
      ...(guide ? { guide } : {}),
      chainChecked: view.chainChecked,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
