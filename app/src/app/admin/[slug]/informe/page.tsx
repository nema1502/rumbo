// El informe para quien auspicia: números, nunca personas. Lo abre quien organiza con su clave, lo imprime desde el
// navegador (la hoja de impresión está en ../../panel.css) o se lo pasa a quien auspicia con un enlace (/informe/<enlace>).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BotonImprimir } from "@/components/panel/BotonImprimir.tsx";
import { AccesoPanel } from "@/components/panel/AccesoPanel.tsx";
import { CompartirInforme } from "@/components/panel/CompartirInforme.tsx";
import { InformeAuspicio } from "@/components/panel/InformeAuspicio.tsx";
import { makeT } from "@/i18n/index.ts";
import { getLang } from "@/i18n/server.ts";
import { pollarEnabled } from "@/server/accounts.ts";
import { reportPath, reportToken } from "@/server/informe/compartido.ts";
import { PANEL_KEY_QUERY, panelAccess } from "@/server/panel-sesion.ts";
import { panelEventBySlug } from "@/server/evento-del-panel.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = makeT(await getLang());
  return { title: t("panel.informe.titulo"), robots: { index: false, follow: false } };
}

export default async function InformePage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const event = await panelEventBySlug(slug, "/informe", query);

  const key = query[PANEL_KEY_QUERY];
  if (typeof key === "string" && key) redirect(`/api/admin/${slug}/entrar?k=${encodeURIComponent(key)}&next=informe`);

  const lang = await getLang();
  const t = makeT(lang);
  if (!(await panelAccess(event))) {
    return <AccesoPanel slug={slug} eventName={event.name} t={t} error={query.error === "clave"} next="informe" conCuenta={pollarEnabled()} />;
  }

  const token = await reportToken(event.id);
  return (
    <section className="informe report-sheet">
      <InformeAuspicio event={event} lang={lang} t={t} />
      <CompartirInforme slug={slug} inicial={token ? reportPath(token) : null} />
      <div className="panel-accion no-imprimir">
        <Link className="enlace" href={`/admin/${slug}`}>
          {t("panel.informe.volver")}
        </Link>
        <BotonImprimir>{t("informe.imprimir")}</BotonImprimir>
      </div>
    </section>
  );
}
