// Importar la lista de invitados de Luma o de Bevy al evento. Hay que haber entrado al panel de ese evento
// (la clave del organizador) y el evento tiene que estar publicado: las credenciales llevan el contrato de su entrada.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Importador } from "@/components/kit/Importador.tsx";
import { AccesoPanel } from "@/components/panel/AccesoPanel.tsx";
import { getT } from "@/i18n/server.ts";
import { accountsEnabled } from "@/server/cuentas-habilitadas.ts";
import { panelEventBySlug } from "@/server/evento-del-panel.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("kit.importar.titulo"), robots: { index: false, follow: false } };
}

export default async function ImportPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { event, access, eventName } = await panelEventBySlug(slug, "/importar", query);

  const t = await getT();
  if (!access) {
    return <AccesoPanel slug={slug} eventName={eventName} t={t} error={query.error === "clave"} next="importar" conCuenta={accountsEnabled()} />;
  }
  if (!event.published) redirect(`/admin/${encodeURIComponent(slug)}/armar`);

  return <Importador slug={slug} volverA={`/admin/${encodeURIComponent(slug)}`} />;
}
