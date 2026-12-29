// El informe para quien auspicia: números, nunca personas. Lo abre quien organiza con su clave, lo imprime desde el
// navegador (components/report/report-print.css) o se lo pasa a quien auspicia con un enlace (/informe/<enlace>).
import type { Metadata } from "next";
import Link from "next/link";
import { BotonImprimir } from "@/components/panel/BotonImprimir.tsx";
import { AccesoPanel } from "@/components/panel/AccesoPanel.tsx";
import { CompartirInforme } from "@/components/panel/CompartirInforme.tsx";
import { InformeAuspicio } from "@/components/panel/InformeAuspicio.tsx";
import { makeT } from "@/i18n/index.ts";
import { getLang } from "@/i18n/server.ts";
import { accountsEnabled } from "@/server/cuentas-habilitadas.ts";
import { reportPath, reportToken } from "@/server/informe/compartido.ts";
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
  const { event, access, eventName } = await panelEventBySlug(slug, "/informe", query);

  const lang = await getLang();
  const t = makeT(lang);
  if (!access) {
    return <AccesoPanel slug={slug} eventName={eventName} t={t} error={query.error === "clave"} next="informe" conCuenta={accountsEnabled()} />;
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
