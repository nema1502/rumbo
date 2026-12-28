// /informe/<enlace>: el informe que recibe quien auspicia. Sin clave y sin cuenta: son números, nunca personas, y salen
// del registro del evento en el momento. El enlace lo da y lo corta quien organiza, desde su informe en el panel.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SceneMore } from "@/components/aura/Scene.tsx";
import { LogoRumbo } from "@/components/Marca.tsx";
import { BotonImprimir } from "@/components/panel/BotonImprimir.tsx";
import { ReportCheck } from "@/components/report/ReportCheck.tsx";
import { ReportScene } from "@/components/report/ReportScene.tsx";
import { ReportAbout, ReportSections } from "@/components/report/ReportSections.tsx";
import "@/components/report/report-print.css";
import { BackToSample } from "@/components/sponsor/BackToSample.tsx";
import { GameDoor } from "@/components/sponsor/game/GameDoor.tsx";
import { makeT } from "@/i18n/index.ts";
import { getLang } from "@/i18n/server.ts";
import { replayedEvent } from "@/lib/replayed-event.ts";
import { readSponsorReport } from "@/server/informe/auspicio.ts";
import { eventOfReport } from "@/server/informe/compartido.ts";
import { practiceEvent } from "@/server/presencia/celular/practica.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ token: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const event = await eventOfReport((await params).token);
  if (!event) return {};
  const t = makeT(await getLang());
  return { title: `${t("panel.informe.titulo")}, ${event.name}`, robots: { index: false, follow: false } };
}

export default async function InformeCompartidoPage({ params }: { params: Params }) {
  const event = await eventOfReport((await params).token);
  if (!event) notFound();
  const lang = await getLang();
  const t = makeT(lang);
  const report = await readSponsorReport(event);
  const about = <ReportAbout t={t} lang={lang} report={report} />;
  const isSample = report.pool?.sample === true;
  const door = isSample && (await practiceEvent()) ? <GameDoor t={t} /> : undefined;
  return (
    <div className="report-sheet">
      {/* En papel, lo primero es de qué evento son los números. */}
      <div className="solo-impresion report-letterhead">
        <LogoRumbo />
        <p>{t("panel.informe.titulo")}</p>
        {about}
      </div>
      <ReportScene t={t} lang={lang} report={report} back={isSample ? <BackToSample t={t} event={event} label={t("informe.volver")} /> : undefined} door={door} />
      <SceneMore className="check">
        {about}
        <ReportSections t={t} lang={lang} report={report} />
        <ReportCheck t={t} contracts={report.contracts} isMadeUp={replayedEvent(event.name) !== null} isSponsorCounting={report.pool?.heldBy === "phone"} />
        <BotonImprimir variante="secundario" grande className="no-imprimir">
          {t("informe.imprimir")}
        </BotonImprimir>
        <p className="solo-impresion">{t("informe.hecho")}</p>
      </SceneMore>
    </div>
  );
}
