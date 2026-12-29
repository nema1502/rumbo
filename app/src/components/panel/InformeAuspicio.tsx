// El informe para quien auspicia, como lo ve quien organiza en su panel: la misma imagen y los mismos números que recibe la otra
// persona en /informe/<enlace>, adentro de la página del panel. Las acciones las pone la página.
import type { CSSProperties } from "react";
import { eventColors } from "@/components/scene/event-colors.ts";
import { ReportCheck } from "@/components/report/ReportCheck.tsx";
import { ReportPicture } from "@/components/report/ReportPicture.tsx";
import { ReportSections } from "@/components/report/ReportSections.tsx";
import "@/components/report/report-print.css";
import { formatDate, type Lang, type T } from "@/i18n/index.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { readSponsorReport } from "@/server/informe/auspicio.ts";
import type { EventRecord } from "@/server/repo.ts";
import { FlatSky } from "@/world/FlatMap.tsx";

export async function InformeAuspicio({ event, lang, t }: { event: EventRecord; lang: Lang; t: T }) {
  const report = await readSponsorReport(event);
  const { date, time } = formatEventWhen(lang, event);
  const cutOff = formatDate(lang, report.generatedAt, event.timezone, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <>
      <header className="pantalla-cabecera">
        <p className="panel-sobre">{t("panel.informe.titulo")}</p>
        <h1>{event.name}</h1>
        <p className="bajada">
          {date}, {time}, {formatEventWhere(event)}
        </p>
        <p className="secundario">{t("informe.corte", { fecha: cutOff })}</p>
      </header>
      <div className="report-card" data-light="night" style={eventColors(report.look) as CSSProperties}>
        <FlatSky look={report.look} light="night" />
        <ReportPicture t={t} lang={lang} report={report} />
      </div>
      <div className="check report-inside">
        <ReportSections t={t} lang={lang} report={report} />
        <ReportCheck t={t} contracts={report.contracts} isSponsorCounting={report.pool?.heldBy === "phone"} />
      </div>
      <p className="apagado chico solo-impresion">{t("informe.hecho")}</p>
    </>
  );
}
