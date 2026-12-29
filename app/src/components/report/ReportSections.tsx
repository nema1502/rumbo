// Lo que sigue a la imagen del informe: qué evento es, qué se llevó la gente, los stands, el auspicio que paga por persona y las
// credenciales. Un renglón por cosa, con su número. Lo que no pasó no ocupa lugar. Sin hooks.
import Link from "next/link";
import type { ReactNode } from "react";
import { salesText, spokenMoney } from "@/components/cobros/words.ts";
import { formatAmount, formatDate, type Lang, type T } from "@/i18n/index.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { keyHolder } from "@/components/sponsor/key-holder.ts";
import type { SponsorReportData } from "@/server/informe/auspicio.ts";
import "./report.css";

interface ReportSectionsProps {
  t: T;
  lang: Lang;
  report: SponsorReportData;
}

/** El nombre entero, cuándo y dónde fue, y de qué momento son los números. */
export function ReportAbout({ t, lang, report: { event, generatedAt } }: ReportSectionsProps) {
  const { date, time } = formatEventWhen(lang, event);
  const cutOff = formatDate(lang, generatedAt, event.timezone, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <header className="report-about">
      <h2 data-dato>{event.name}</h2>
      <p data-dato>
        {date}, {time}
      </p>
      <p data-dato>{formatEventWhere(event)}</p>
      <p>{t("informe.corte", { fecha: cutOff })}</p>
    </header>
  );
}

export function ReportSections({ t, lang, report: { benefits, stands, sales, tickets, pool } }: ReportSectionsProps) {
  const n = (value: number) => formatAmount(lang, value);
  const handed = benefits.filter(({ granted }) => granted > 0);
  const visited = stands.filter(({ visits }) => visits > 0);
  const issued = tickets.filter((ticket) => ticket.issued > 0);
  return (
    <>
      {handed.length > 0 && (
        <Rows title={t("informe.canjes")}>
          {handed.map(({ id, name, redeemed, granted }) => (
            <Row key={id} name={name} value={n(redeemed)} note={t("informe.dato.de", { n: n(granted) })} share={redeemed / granted} />
          ))}
        </Rows>
      )}
      {visited.length > 0 && (
        <Rows title={t("informe.stands")}>
          {visited.map(({ id, name, visits }) => (
            <Row key={id} name={name} value={n(visits)} note={t(visits === 1 ? "informe.visita" : "informe.visitas")} />
          ))}
        </Rows>
      )}
      {sales && (
        <section>
          <h3>{t("cobros.informe.titulo")}</h3>
          <p>{t("cobros.informe.total", { monto: spokenMoney(t, lang, sales.cents), ventas: salesText(t, sales.count) })}</p>
        </section>
      )}
      {pool && (
        <section>
          <h3>{t("informe.auspicio")}</h3>
          {pool.view ? (
            <dl className="check-deal">
              <Total value={n(pool.view.people)} label={t("informe.auspicio.contadas")} />
              <Total value={n(pool.view.released)} label={t("informe.auspicio.pago")} />
              <Total value={n(pool.view.refund)} label={t(pool.view.closed ? "informe.auspicio.volvio" : "informe.auspicio.vuelve")} />
            </dl>
          ) : (
            <p>{t("informe.auspicio.sinLeer")}</p>
          )}
          <p>{t(`informe.auspicio.quien.${keyHolder("sponsor", { own: { autoAuthorize: pool.sample, heldBy: pool.heldBy }, isPractice: false, isScripted: false })}`)}</p>
          <Link className="check-event" href={pool.path} prefetch={false}>
            {t("informe.auspicio.ver")}
          </Link>
        </section>
      )}
      {issued.length > 0 && (
        <Rows title={t("informe.entradas")}>
          {issued.map((ticket) => (
            <Row key={ticket.id} name={ticket.name} value={n(ticket.issued)} />
          ))}
        </Rows>
      )}
    </>
  );
}

const Rows = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h3>{title}</h3>
    <ul className="report-rows">{children}</ul>
  </section>
);

/** `share`: qué parte es, de 0 a 1. Es una barra, y el número ya lo dice con cifras. */
function Row({ name, value, note, share }: { name: string; value: string; note?: string; share?: number }) {
  return (
    <li>
      <span data-dato>{name}</span>
      <span className="report-count">
        <b>{value}</b> {note}
      </span>
      {share !== undefined && (
        <svg className="report-share" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
          <rect width="100" height="4" />
          <rect width={(Math.min(1, share) * 100).toFixed(1)} height="4" />
        </svg>
      )}
    </li>
  );
}

const Total = ({ value, label }: { value: string; label: string }) => (
  <div>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
);
