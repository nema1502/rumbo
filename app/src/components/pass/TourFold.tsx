"use client";
// La guía del evento de muestra, explicada: para quien quiere saber qué es cada luz del aro. Está en la hoja, cerrada. La escena no la
// necesita: ahí alcanzan las luces y el botón.
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { guideTable, type GuideStep } from "@/lib/guia-muestra.ts";
import { Icon } from "@/world/icons.tsx";
import { Fold } from "./Fold.tsx";
import { STEP_TEXT } from "./StepsList.tsx";
import { useSampleTour } from "./useSampleTour.ts";

export function TourFold({ passId }: { passId: string }) {
  const t = useT();
  const lang = useLang();
  const { benefits } = useEstadoCredencial();
  const tour = useSampleTour(passId);
  if (!tour) return null;
  const { guide, steps, isOver } = tour;
  const { sponsor } = guide;
  const vars = { monto: formatAmount(lang, sponsor?.perPerson ?? 0), mesa: guideTable(guide.stations, benefits)?.name ?? "" };
  const done = steps.filter(({ status }) => status === "done").length;

  /** Lo que hay para contar de cada paso, como está ahora. */
  const explain = ({ id, status }: GuideStep): string => {
    if (status === "counting") return t("muestra.auspicio.contando");
    if (status === "missed") return t(`muestra.auspicio.${sponsor?.closed}`);
    return t(id === "door" && !sponsor ? "muestra.puerta.sinAuspicio" : `muestra.${STEP_TEXT[id]}.texto`, vars);
  };

  return (
    <Fold icon="compass" title={t("muestra.guia.titulo")} note={t("mundo.camino.avance", { n: done, total: steps.length })}>
      <ol className="tour">
        {steps.map((step) => {
          const isDone = step.status === "done";
          return (
            <li key={step.id} data-done={isDone || undefined}>
              {isDone && <Icon name="check" />}
              <strong>{t(`muestra.${STEP_TEXT[step.id]}.${isDone ? "hecho" : "titulo"}`, vars)}</strong>
              <p>{explain(step)}</p>
              {step.id === "sponsor" && (isDone || step.status === "missed") && (
                <a className="enlace" href={step.href} target="_blank" rel="noopener">
                  {t("muestra.auspicio.boton")}
                </a>
              )}
            </li>
          );
        })}
      </ol>
      {isOver && <p>{t("muestra.guia.finTexto")}</p>}
    </Fold>
  );
}
