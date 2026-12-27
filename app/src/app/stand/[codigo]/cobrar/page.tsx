// La caja del stand: se abre con su código de puesto, el mismo de su escáner y de su panel. En la edición de Solana no está.
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Caja } from "@/components/cobros/Caja.tsx";
import { ClosedBooth } from "@/components/cobros/ClosedBooth.tsx";
import { getT } from "@/i18n/server.ts";
import { chargesEnabled, tillOf } from "@/server/cobros/caja.ts";
import { tillTicket } from "@/server/cobros/pedido.ts";
import { fairPlace } from "@/server/cobros/vista.ts";
import { authorizeStandCode, getStand } from "@/server/stands.ts";

export const dynamic = "force-dynamic";
/** Que la pantalla llegue hasta los bordes del celular: el margen seguro lo pone la caja. */
export const viewport: Viewport = { viewportFit: "cover" };

type Params = Promise<{ codigo: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("cobros.caja.titulo"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function TillPage({ params }: { params: Params }) {
  if (!(await chargesEnabled())) notFound();
  const { codigo } = await params;
  const code = decodeURIComponent(codigo);
  const auth = await authorizeStandCode(code, await headers());
  const stand = auth.ok ? await getStand(auth.stand.id) : null;
  if (!auth.ok || !stand) return <ClosedBooth isBlocked={!auth.ok && auth.reason === "blocked"} />;
  const { event } = auth.access;
  const [ficha, till, place] = await Promise.all([tillTicket(event.id, code), tillOf(stand, event), fairPlace(event)]);
  return <Caja codigo={code} ficha={ficha} initial={till} place={place} />;
}
