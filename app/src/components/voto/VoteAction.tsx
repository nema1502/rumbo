"use client";
// El único botón de la votación: lo que se puede hacer ahora, si hay algo.
import { goTo } from "@/components/pass/go-to.ts";
import { Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { VoteView } from "@/lib/voto/escena.ts";
import type { Voto } from "./useVoto.ts";

interface VoteActionProps {
  view: VoteView;
  vote: Voto;
  isSample: boolean;
  hasChoice: boolean;
  /** La página pública de esta votación. */
  result: string;
  onCast: () => void;
}

export function VoteAction({ view, vote, isSample, hasChoice, result, onCast }: VoteActionProps) {
  const t = useT();
  const { fase, busy } = vote;
  const toPublicPage = (label: string) => (
    <BotonEnlace href={result} prefetch={false}>
      {t(label)}
    </BotonEnlace>
  );
  switch (view) {
    case "choose":
      // Sin nada elegido no se apaga: tocarlo hace flamear las banderas.
      return (
        <Boton className={hasChoice ? undefined : "vote-not-yet"} onClick={onCast}>
          {t("voto.tarjeta.votar")}
        </Boton>
      );
    case "retry":
      return <Boton onClick={onCast}>{t("voto.tarjeta.mandarDeNuevo")}</Boton>;
    case "join":
      return (
        <Boton aria-busy={busy === "enrolling"} onClick={() => void vote.enrollMe()}>
          {t(busy === "enrolling" ? "voto.tarjeta.avance.enrolling" : "voto.tarjeta.anotarme")}
        </Boton>
      );
    case "countdown":
      return (
        <Boton variante="secundario" onClick={vote.dontWait}>
          {t("voto.tarjeta.ahoraIgual")}
        </Boton>
      );
    case "notice":
      if (fase === "sinConexion") return <Boton onClick={vote.retry}>{t("voto.tarjeta.reintentar")}</Boton>;
      return fase === "cerrada" ? toPublicPage("voto.tarjeta.resultado") : null;
    case "won":
      return toPublicPage("voto.publica.como");
    case "up":
      // En el evento de muestra, después de votar se vuelve a la credencial, que está más arriba en esta misma página.
      return isSample ? (
        <Boton onClick={(event) => void goTo("guia", event.currentTarget)}>{t("muestra.escaner.volver")}</Boton>
      ) : (
        toPublicPage("voto.tarjeta.comoVa")
      );
    default:
      return null;
  }
}
