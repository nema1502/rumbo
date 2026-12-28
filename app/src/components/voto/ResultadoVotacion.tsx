"use client";
// Una votación a la vista de cualquiera. Abierta muestra cuántos entraron, se anotaron y votaron, y un farol por cada voto: si se
// viera cuántos lleva cada opción, quien está al lado tuyo sabría qué votaste al ver cuál sube, y la gente votaría a la que va
// ganando. Cerrada, quién ganó. Se pone al día sola, para dejarla en la pantalla del evento.
import { Dial } from "@/components/scene/Dial.tsx";
import { Scene, SceneMore } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Aviso } from "@/components/ui.tsx";
import { waitingOf, type EventCoverData } from "@/components/world/cover/event-island.ts";
import { useT } from "@/i18n/client.tsx";
import type { BallotView } from "@/lib/voto/tipos.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { ComoComprobarlo } from "./ComoComprobarlo.tsx";
import { PLAIN_ISLAND } from "./plain-island.ts";
import { useVotacion } from "./useVotacion.ts";
import { VoteOpen } from "./VoteOpen.tsx";
import { VoteWon } from "./VoteWon.tsx";
import "./vote.css";
import "./result.css";
import "./voto.css";

const REFRESCO_MS = 5_000;

interface Props {
  id: string;
  /** Null si la red no contestó al abrir la página: se vuelve a pedir desde acá. */
  initial: BallotView | null;
  island?: EventCoverData;
}

export function ResultadoVotacion({ id, initial, island = PLAIN_ISLAND }: Props) {
  const t = useT();
  const { ballot, failed } = useVotacion(id, initial, REFRESCO_MS);
  const isle = <FlatMap look={island.look} places={island.places} inside={island.entered} waiting={waitingOf(island)} open />;
  if (!ballot) {
    return (
      <Scene tone="night" look={island.look} isle={isle}>
        <SceneBar />
        <Dial needle="search" className="result-search" />
        <p className="vote-notice" role="status">
          {t(failed ? "voto.tarjeta.sinConexion" : "voto.publica.abriendo")}
        </p>
      </Scene>
    );
  }
  return (
    <>
      <div className="vote result" data-view={ballot.status}>
        <Scene tone="night" look={island.look} isle={isle}>
          {ballot.status === "open" ? <VoteOpen ballot={ballot} /> : <VoteWon ballot={ballot} />}
        </Scene>
      </div>
      <SceneMore>
        {failed && <Aviso>{t("voto.publica.sinConexion")}</Aviso>}
        <ComoComprobarlo ballot={ballot} t={t} />
      </SceneMore>
    </>
  );
}
