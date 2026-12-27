// El informe para quien auspicia: números, nunca personas. Lo abre quien organiza con su clave y lo
// imprime desde el navegador (la hoja de impresión está en ../../panel.css).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BotonImprimir } from "@/components/panel/BotonImprimir.tsx";
import { AccesoPanel } from "@/components/panel/AccesoPanel.tsx";
import { Comprobar } from "@/components/Comprobar.tsx";
import { Contador } from "@/components/panel/Contador.tsx";
import { Aviso, Tarjeta } from "@/components/ui.tsx";
import { formatDate, makeT } from "@/i18n/index.ts";
import { getLang } from "@/i18n/server.ts";
import { pollarEnabled } from "@/server/accounts.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { explorerUrl, reportNetwork } from "@/server/explorador.ts";
import { contractBenefits, getSponsorReport } from "@/server/panel.ts";
import { PANEL_KEY_QUERY, panelAccess } from "@/server/panel-sesion.ts";
import { getRepo } from "@/server/repo.ts";
import { panelEventBySlug } from "@/server/evento-del-panel.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = makeT(await getLang());
  return { title: t("panel.informe.titulo"), robots: { index: false, follow: false } };
}

const porcentaje = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);

export default async function InformePage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const repo = getRepo();
  const event = await panelEventBySlug(slug, "/informe", query);

  const key = query[PANEL_KEY_QUERY];
  if (typeof key === "string" && key) redirect(`/api/admin/${slug}/entrar?k=${encodeURIComponent(key)}&next=informe`);

  const lang = await getLang();
  const t = makeT(lang);
  if (!(await panelAccess(event))) {
    return <AccesoPanel slug={slug} eventName={event.name} t={t} error={query.error === "clave"} next="informe" conCuenta={pollarEnabled()} />;
  }

  const [report, tickets] = await Promise.all([getSponsorReport(event, repo), repo.listTicketTypes(event.id)]);
  // Cada tipo de entrada tiene su contrato; los que comparten uno van en el mismo enlace.
  const contracts = await Promise.all(
    [...new Set(tickets.map((ticket) => ticket.contractId).filter((id) => id !== null))].map(async (id) => {
      const suyas = tickets.filter((ticket) => ticket.contractId === id);
      return {
        url: explorerUrl(reportNetwork(), "contract", id),
        etiqueta: t("comprobar.abrir", { nombre: suyas.map((ticket) => ticket.name).join(", ") }),
        canjes: await contractBenefits(suyas, repo),
      };
    }),
  );
  const corte = formatDate(lang, report.generatedAt, event.timezone, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const when = formatEventWhen(lang, event);
  const lugar = formatEventWhere(event);
  const titular = report.headline;

  return (
    <section className="informe">
      <header className="pantalla-cabecera">
        <p className="panel-sobre">{t("panel.informe.titulo")}</p>
        <h1>{event.name}</h1>
        <p className="bajada">
          {when.date}, {when.time}, {lugar}
        </p>
        <p className="secundario">{t("panel.informe.corte", { fecha: corte })}</p>
      </header>

      {titular ? (
        <div className="informe-titular">
          <strong>{t("panel.informe.titular", { beneficio: titular.name, canjeados: titular.redeemed, otorgados: titular.granted })}</strong>
          <div className="barra barra-verde" role="progressbar" aria-valuemin={0} aria-valuemax={titular.granted} aria-valuenow={titular.redeemed}>
            <span style={{ width: `${porcentaje(titular.redeemed, titular.granted)}%` }} />
          </div>
        </div>
      ) : (
        <Aviso>{t("panel.informe.sinBeneficios")}</Aviso>
      )}

      <div className="informe-cifras">
        <Contador
          etiqueta={t("panel.informe.credenciales")}
          valor={report.issued}
          total={report.capacity}
          detalle={report.capacity ? t("panel.contador.deCupo", { total: report.capacity }) : t("panel.contador.sinCupo")}
        />
        <Contador
          etiqueta={t("panel.informe.entraron")}
          valor={report.checkedIn}
          total={report.issued}
          detalle={t("panel.informe.porcentaje", { porcentaje: porcentaje(report.checkedIn, report.issued) })}
          tono="verde"
        />
      </div>

      <Tarjeta>
        <h2>{t("panel.informe.entradas")}</h2>
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{t("panel.informe.col.entrada")}</th>
              <th scope="col" className="num">
                {t("panel.informe.col.cantidad")}
              </th>
            </tr>
          </thead>
          <tbody>
            {report.ticketTypes.map((ticket) => (
              <tr key={ticket.id}>
                <td>{ticket.name}</td>
                <td className="num">{ticket.issued}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Tarjeta>

      <Tarjeta>
        <h2>{t("panel.informe.canjes")}</h2>
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{t("panel.informe.col.beneficio")}</th>
              <th scope="col" className="num">
                {t("panel.informe.col.otorgados")}
              </th>
              <th scope="col" className="num">
                {t("panel.informe.col.canjeados")}
              </th>
              <th scope="col" className="num">
                {t("panel.informe.col.porcentaje")}
              </th>
            </tr>
          </thead>
          <tbody>
            {report.benefits.map((benefit) => (
              <tr key={benefit.id}>
                <td>{benefit.name}</td>
                <td className="num">{benefit.granted}</td>
                <td className="num">{benefit.redeemed}</td>
                <td className="num">{t("panel.informe.pct", { n: porcentaje(benefit.redeemed, benefit.granted) })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Tarjeta>

      {report.duplicatesRejected > 0 && <p className="secundario chico">{t("panel.informe.dobles", { n: report.duplicatesRejected })}</p>}
      <p className="apagado chico">{t("panel.informe.nota")}</p>
      <Comprobar t={t} texto={t("comprobar.evento")} enlaces={contracts} className="no-imprimir" />
      <p className="apagado chico solo-impresion">{t("panel.informe.hecho")}</p>

      <div className="panel-accion no-imprimir">
        <Link className="enlace" href={`/admin/${slug}`}>
          {t("panel.informe.volver")}
        </Link>
        <BotonImprimir>{t("panel.informe.imprimir")}</BotonImprimir>
      </div>
    </section>
  );
}
