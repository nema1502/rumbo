"use client";
// Las luces del aro, para quien no las ve: una lista de pasos con cómo está cada uno. Dice lo mismo que se ve, y nada más.
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { GuideStepId } from "@/lib/guia-muestra.ts";
import type { Light } from "./day.ts";
import type { SampleTour } from "./useSampleTour.ts";

/** El medio de las claves de cada paso en i18n/muestra.ts. */
const STEP_TEXT: Record<GuideStepId, string> = { door: "puerta", table: "mesa", sponsor: "auspicio", vote: "voto", report: "informe" };

export function StepsList({ tour: { steps, table, perPerson }, lights }: { tour: SampleTour; lights: readonly Light[] }) {
  const t = useT();
  const vars = { mesa: table, monto: formatAmount(useLang(), perPerson) };
  return (
    <ol className="oculto-visual" aria-label={t("pase.pasos")}>
      {steps.map(({ id }, i) => (
        <li key={id} aria-current={lights[i] === "next" ? "step" : undefined}>
          {t(`muestra.${STEP_TEXT[id]}.${lights[i] === "on" ? "hecho" : "titulo"}`, vars)}. {t(`pase.luz.${lights[i]}`)}.
        </li>
      ))}
    </ol>
  );
}
