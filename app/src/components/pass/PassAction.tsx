"use client";
// El único botón de la credencial: lo que sigue. Siempre en el mismo lugar, donde llega el pulgar.
import { useT } from "@/i18n/client.tsx";
import type { GuideStep } from "@/lib/guia-muestra.ts";

/** Lleva a la tarjeta de votar, que está más abajo en esta misma página. Sin cambiar la dirección: con un #ancla de por medio, Atrás no volvía a la credencial. */
const goTo = (anchor: string) => document.getElementById(anchor.slice(1))?.scrollIntoView();

interface PassActionProps {
  /** El paso que toca en el evento de muestra. */
  step?: GuideStep | null;
  /** La votación abierta donde puede votar ahora, en un evento cualquiera. */
  ballotId?: string;
  onReport?: () => void;
  /** Abrir la credencial encendida para compartirla. */
  onShare?: () => void;
}

export function PassAction({ step, ballotId, onReport, onShare }: PassActionProps) {
  const t = useT();
  const vote = step?.id === "vote" ? step.href : ballotId ? `#voto-${ballotId}` : null;
  if (vote) {
    return (
      <button type="button" className="boton boton-primario" onClick={() => goTo(vote)}>
        {t("pase.boton.vote")}
      </button>
    );
  }
  if (!step) {
    return onShare ? (
      <button type="button" className="boton boton-primario" onClick={onShare}>
        {t("pase.compartir")}
      </button>
    ) : null;
  }
  // En otra pestaña: esta es la credencial que se va a leer, y tiene que seguir abierta.
  return (
    <a className="boton boton-primario" href={step.href} target="_blank" rel="noopener" onClick={step.id === "report" ? onReport : undefined}>
      {t(`pase.boton.${step.id}`)}
    </a>
  );
}
