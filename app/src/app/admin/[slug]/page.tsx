// El panel de quien organiza. Entra con la clave del evento (la primera vez en el enlace ?k=..., que
// /api/admin/<evento>/entrar guarda en una cookie; después, con la cookie) o con la sesión de la cuenta de
// organizador que creó el evento (/admin).
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Contar } from "@/components/Contar.tsx";
import { AccesoPanel } from "@/components/panel/AccesoPanel.tsx";
import { PanelCliente } from "@/components/panel/PanelCliente.tsx";
import { admin } from "@/i18n/admin.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { pollarEnabled, pollarPublishableKey } from "@/server/accounts.ts";
import { canSendMail } from "@/server/mailer.ts";
import { listTeam } from "@/server/coorganizar.ts";
import { ensureStationCodes, getPanelState } from "@/server/panel.ts";
import { getRepo } from "@/server/repo.ts";
import { panelEventBySlug } from "@/server/evento-del-panel.ts";
import { sponsorshipState } from "@/server/presencia/pozo-evento.ts";
import { panelProposal } from "@/server/world/after-publish.ts";
import { eventSales } from "@/server/cobros/ventas.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("panel.titulo"), robots: { index: false, follow: false } };
}

export default async function AdminPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const repo = getRepo();
  const { event, access, eventName } = await panelEventBySlug(slug, "", query);

  const t = await getT();
  if (!access) return <AccesoPanel slug={slug} eventName={eventName} t={t} error={query.error === "clave"} conCuenta={pollarEnabled()} />;

  // Un borrador todavía no tiene panel: se arma primero (kit/borrador.ts).
  if (!event.published) redirect(`/admin/${encodeURIComponent(slug)}/armar`);

  await ensureStationCodes(event, repo);
  // Si se cerró la pestaña de publicar con credenciales del equipo por preparar, el panel lo dice (con sus nombres) y la retoma.
  const pending = event.contractId ? [] : (await repo.listTicketTypes(event.id)).filter((type) => !type.contractId).map((type) => type.name);
  const guia = admin[await getLang()];
  return (
    <>
      <Contar page="/admin/[slug]" slug={slug} />
      <PanelCliente
        slug={slug}
        canSendMail={canSendMail()}
        initial={await getPanelState(event, repo)}
        publicado={query.publicado === "1"}
        porPreparar={pending}
        recienSumado={query.equipo === "1"}
        via={access.via}
        pollarKey={access.via === "organizer" ? pollarPublishableKey() : null}
        equipo={access.role === "owner" ? await listTeam(event) : null}
        auspicio={await sponsorshipState(event.id, { chain: false })}
        propuesta={await panelProposal(event)}
        ventas={await eventSales(event)}
      />
      <p>
        <a className="enlace" href={guia["admin.guia.url"]} rel="noopener">
          {guia["admin.guia"]}
        </a>
      </p>
    </>
  );
}
