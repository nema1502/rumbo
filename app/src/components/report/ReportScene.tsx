// El informe que recibe quien auspicia, en una imagen: es de noche, y hay una luz prendida por cada persona que vino. Debajo, tres
// cosas con su número. Ningún nombre. Lo demás sigue al deslizar (ReportSections.tsx). Sin hooks.
import type { ReactNode } from "react";
import { Scene } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { BotonImprimir } from "@/components/panel/BotonImprimir.tsx";
import { Ground } from "@/components/sponsor/Ground.tsx";
import { Truth } from "@/components/sponsor/Truth.tsx";
import "@/components/sponsor/sponsor-scene.css";
import { formatDate, type Lang, type T } from "@/i18n/index.ts";
import type { SponsorReportData } from "@/server/informe/auspicio.ts";
import { ReportPicture } from "./ReportPicture.tsx";
import { lightGrid } from "./report-view.ts";
import { ROOM } from "./Lights.tsx";

interface ReportSceneProps {
  t: T;
  lang: Lang;
  report: SponsorReportData;
  /** El botón para volver, si se llegó desde la credencial de muestra. Sin él, el botón es el de comprobarlo. */
  back?: ReactNode;
}

export function ReportScene({ t, lang, report, back }: ReportSceneProps) {
  const { event, look, generatedAt, signedUp, cameIn, pool } = report;
  const day = formatDate(lang, generatedAt, event.timezone, { day: "numeric", month: "short" });
  const each = lightGrid(signedUp, cameIn, ROOM)?.each ?? 1;
  const truths = [pool?.sample ? t("pozo.verdad.sample") : pool ? t("pozo.verdad.event") : "", each > 1 ? t("informe.luz", { n: each }) : ""].filter(Boolean);
  const check = (
    <a className="boton boton-primario" href="#comprobar">
      {t("pozo.comprobalo")}
    </a>
  );
  const action = (
    <div className="report-actions">
      {back ?? check}
      <BotonImprimir className="report-print" aria-label={t("informe.imprimir")}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
        </svg>
      </BotonImprimir>
    </div>
  );
  return (
    <Scene tone="night" look={look} className="sponsor-scene report" action={action}>
      <SceneBar event={event.name} aside={<time data-dato dateTime={generatedAt}>{day}</time>} />
      <h1 className="oculto-visual">
        {t("panel.informe.titulo")}, {event.name}
      </h1>
      <ReportPicture t={t} lang={lang} report={report} ground={<Ground />} />
      {(truths.length > 0 || back) && <Truth check={back ? t("pozo.comprobalo") : undefined}>{truths.join(" ")}</Truth>}
    </Scene>
  );
}
