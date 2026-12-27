// El cuerpo del informe para quien auspicia: números, nunca personas. Lo muestran la página del panel, para quien organiza,
// y /informe/<enlace>, para quien lo recibe. Lee los datos en el momento; las acciones las pone cada página.
import Link from "next/link";
import { Comprobar } from "@/components/Comprobar.tsx";
import { VolverACredencial } from "@/components/evento/VolverACredencial.tsx";
import { Contador } from "@/components/panel/Contador.tsx";
import { montoEscrito, ventasEscritas } from "@/components/cobros/Papel.tsx";
import { Aviso, Tarjeta } from "@/components/ui.tsx";
import { formatAmount, formatDate, type Lang, type T } from "@/i18n/index.ts";
import { salesTotal } from "@/server/cobros/ventas.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { explorerUrl, reportNetwork } from "@/server/explorador.ts";
import { contractBenefits, getSponsorReport } from "@/server/panel.ts";
import { eventPoolNumbers } from "@/server/presencia/pozo-evento.ts";
import { getRepo, type EventRecord } from "@/server/repo.ts";

const porcentaje = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);

export async function InformeAuspicio({ event, lang, t }: { event: EventRecord; lang: Lang; t: T }) {
  const repo = getRepo();
  const [report, tickets, pozo, ventas] = await Promise.all([getSponsorReport(event, repo), repo.listTicketTypes(event.id), eventPoolNumbers(event.id), salesTotal(event.id)]);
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
  const auspicio = pozo && (
    <Tarjeta>
      <h2>{t("panel.auspicio.titulo")}</h2>
      <p>{pozo.view ? t("panel.informe.pozo", { n: pozo.view.people, maximo: pozo.view.maxPeople, monto: formatAmount(lang, pozo.view.released) }) : t("panel.informe.pozoSinLeer")}</p>
      <Link className="enlace no-imprimir" href={pozo.path} prefetch={false}>
        {t("panel.auspicio.ver")}
      </Link>
    </Tarjeta>
  );

  return (
    <>
      <header className="pantalla-cabecera">
        <p className="panel-sobre">{t("panel.informe.titulo")}</p>
        <h1>{event.name}</h1>
        <p className="bajada">
          {when.date}, {when.time}, {lugar}
        </p>
        <p className="secundario">{t("panel.informe.corte", { fecha: corte })}</p>
      </header>

      {/* En el evento de muestra se llega desde la guía, a ver lo que pagó el auspicio: va primero, con el camino de vuelta. */}
      {pozo?.sample && (
        <>
          <Aviso>{t("pozo.deMuestra")}</Aviso>
          {auspicio}
          <div className="no-imprimir">
            <VolverACredencial eventId={event.id} />
          </div>
        </>
      )}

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

      {!pozo?.sample && auspicio}

      {ventas && (
        <Tarjeta>
          <h2>{t("cobros.informe.titulo")}</h2>
          <p>{t("cobros.informe.total", { monto: montoEscrito(t, lang, ventas.cents), ventas: ventasEscritas(t, ventas.count) })}</p>
        </Tarjeta>
      )}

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
    </>
  );
}
