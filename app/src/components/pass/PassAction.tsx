"use client";
// El único botón de la credencial: lo que sigue. Siempre en el mismo lugar, donde llega el pulgar.
import { useT } from "@/i18n/client.tsx";
import type { GuideStep } from "@/lib/guia-muestra.ts";
import { goTo } from "./go-to.ts";

/** El nombre de una cosa adentro de una frase: "Polera" va con minúscula, y "T-shirt" queda como está. */
const inPhrase = (name: string): string => name.replace(/^\p{Lu}(?=\p{Ll})/u, (letter) => letter.toLocaleLowerCase());

interface PassActionProps {
  /** El paso que toca en el evento de muestra, y qué se retira en la mesa. */
  step?: GuideStep | null;
  table?: string;
  /** La votación abierta donde puede votar ahora, en un evento cualquiera. */
  ballotId?: string;
  onReport?: () => void;
  /** Abrir la credencial encendida para compartirla. */
  onShare?: () => void;
}

export function PassAction({ step, table = "", ballotId, onReport, onShare }: PassActionProps) {
  const t = useT();
  // La votación está más abajo, en esta misma página
  const vote = step?.id === "vote" ? step.href.slice(1) : ballotId ? `voto-${ballotId}` : null;
  if (vote) {
    return (
      <button type="button" className="boton boton-primario" onClick={(event) => void goTo(vote, event.currentTarget)}>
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
      {t(`pase.boton.${step.id}`, { mesa: inPhrase(table) })}
    </a>
  );
}
