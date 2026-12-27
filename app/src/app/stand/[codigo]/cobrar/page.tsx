// La caja del stand: se abre con su código de puesto, el mismo de su escáner y de su panel. En la edición de Solana no está.
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Caja } from "@/components/cobros/Caja.tsx";
import "@/components/cobros/caja.css";
import "@/components/cobros/cobro.css";
import { BotonEnlace, Pantalla } from "@/components/ui.tsx";
import { getT } from "@/i18n/server.ts";
import { chargesEnabled, tillOf } from "@/server/cobros/caja.ts";
import { tillTicket } from "@/server/cobros/pedido.ts";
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
  const t = await getT();
  const auth = await authorizeStandCode(code, await headers());
  const stand = auth.ok ? await getStand(auth.stand.id) : null;
  if (!auth.ok || !stand) {
    return (
      <Pantalla
        titulo={t("cobros.caja.titulo")}
        bajada={!auth.ok && auth.reason === "blocked" ? t("stands.panel.demasiados") : t("stands.panel.codigoMal")}
        accion={
          <BotonEnlace href="/scan" grande>
            {t("stands.panel.volver")}
          </BotonEnlace>
        }
      />
    );
  }
  const { event } = auth.access;
  return <Caja codigo={code} ficha={await tillTicket(event.id, code)} initial={await tillOf(stand, event)} />;
}
