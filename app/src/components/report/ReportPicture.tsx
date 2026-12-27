// La imagen del informe: el número, las luces y las tres cosas. La usan la página que recibe quien auspicia, donde es una escena
// entera, y la del panel, donde va adentro de una tarjeta de noche. Sin hooks.
import type { ReactNode } from "react";
import { Big } from "@/components/aura/Big.tsx";
import type { Lang, T } from "@/i18n/index.ts";
import { formatAmount } from "@/i18n/index.ts";
import type { SponsorReportData } from "@/server/informe/auspicio.ts";
import { Lights } from "./Lights.tsx";
import { ReportFacts } from "./ReportFacts.tsx";
import { reportFacts } from "./report-view.ts";
import "./report.css";

interface ReportPictureProps {
  t: T;
  lang: Lang;
  report: SponsorReportData;
  /** Lo que va atrás de las luces. */
  ground?: ReactNode;
}

export function ReportPicture({ t, lang, report: { signedUp, cameIn, benefits, headlineId, stands, repeats, pool }, ground }: ReportPictureProps) {
  const facts = reportFacts({
    benefits,
    headlineId,
    paid: pool?.view?.released ?? 0,
    returned: pool?.view?.closed ? pool.view.refund : 0,
    standVisits: stands.reduce((total, { visits }) => total + visits, 0),
    repeats,
  });
  const label = signedUp === 0 ? t("informe.nadie") : t(cameIn === 1 ? "informe.entro" : "informe.entraron", { n: formatAmount(lang, signedUp) });
  return (
    <>
      <Big value={cameIn} label={label} />
      <div className="sponsor-floor">
        {ground}
        <Lights signedUp={signedUp} cameIn={cameIn} />
        <ReportFacts t={t} lang={lang} facts={facts} />
      </div>
    </>
  );
}
