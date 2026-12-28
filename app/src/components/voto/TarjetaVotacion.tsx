"use client";
// La votación en la credencial, como una escena: atardece y hay una sola cosa para hacer. Se toca un proyecto y se vota; el voto se
// dobla, se enciende y sube con los demás. En un evento de verdad, antes hay que anotarse y esperar unos minutos, para que nadie
// pueda unir el voto con la persona; en el de muestra es un solo gesto.
//
// Acá solo se dibuja. En qué paso está cada quien, y anotarse y votar, es de useVoto.ts; qué se ve en cada momento, de
// lib/voto/escena.ts. El camino del voto, con lo que se puede y no se puede asegurar, está en circuits/vote/README.md.
import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Big } from "@/components/scene/Big.tsx";
import { nameSize } from "@/components/scene/big-name.ts";
import { tick } from "@/components/scene/camera.ts";
import { Scene } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { waitingOf, type EventCoverData } from "@/components/world/cover/event-island.ts";
import { useT } from "@/i18n/client.tsx";
import { lightOf, shortErrorKey, voteView, type Fase, type VoteView } from "@/lib/voto/escena.ts";
import { isSecret } from "@/lib/voto/mezcla.ts";
import { insideAnotherApp } from "@/lib/voto/navegador.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { PLAIN_ISLAND } from "./plain-island.ts";
import { useVoto } from "./useVoto.ts";
import "./result.css";
import "./vote.css";
import { VoteAction } from "./VoteAction.tsx";
import { VoteClock } from "./VoteClock.tsx";
import { VoteFlags } from "./VoteFlags.tsx";
import { VoteJoin } from "./VoteJoin.tsx";
import { VoteSky } from "./VoteSky.tsx";
import { VoteTrust } from "./VoteTrust.tsx";
import { VoteWon } from "./VoteWon.tsx";

// Solo para quien tiene la credencial a nombre de su propia cuenta: trae el ingreso con Google, que pesa.
const AnotarConCuenta = dynamic(() => import("./AnotarConCuenta.tsx").then((m) => m.AnotarConCuenta), { ssr: false });

/** El lugar de la pregunta, en un celular de 390. */
const QUESTION_ROOM = { width: 350, height: 132, most: 46 };

/** Lo que se dice cuando no hay nada que tocar. */
const NOTICES: Partial<Record<Fase, string>> = { otro: "voto.tarjeta.otro", cerrada: "voto.tarjeta.cerrada", sinConexion: "voto.tarjeta.sinConexion" };
/** Y lo que explica cada momento, al principio del "?". */
const REASONS: Partial<Record<Fase | VoteView, readonly string[]>> = {
  otro: ["voto.tarjeta.otroTexto"], join: ["voto.tarjeta.celular"], people: ["voto.tarjeta.porqueGente"], countdown: ["voto.tarjeta.mezclando", "voto.tarjeta.mezclandoNota"],
};

interface Props {
  ballotId: string;
  question: string;
  status: "open" | "closed";
  passId: string;
  accessKey: string;
  checkedIn: boolean;
  pollarKey: string | null;
  island?: EventCoverData;
  /** Solo en el evento de muestra: anotarse y votar son un gesto, y al votar se vuelve a la credencial. */
  muestra?: true;
  /** Ya no hay nada que hacer desde acá: votó, o se anotó desde otro navegador. */
  onResuelta: () => void;
}

export function TarjetaVotacion({ ballotId, question, status, passId, accessKey, checkedIn, pollarKey, island = PLAIN_ISLAND, muestra, onResuelta }: Props) {
  const t = useT();
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const isSample = muestra === true;
  const [option, setOption] = useState<number | null>(null);
  const [nudge, setNudge] = useState(0);
  /** La papeleta que se ve doblarse. Se queda sin nombre apenas el voto cuenta. */
  const [paper, setPaper] = useState<{ option: number; label: string } | null>(null);
  const [isInsideApp, setInsideApp] = useState(false);
  useEffect(() => setInsideApp(insideAnotherApp(navigator.userAgent, window.matchMedia("(display-mode: standalone)").matches)), []);

  const vote = useVoto({
    ballotId, question, status, passId, accessKey, checkedIn, isSample, onResuelta,
    onPaso: () => requestAnimationFrame(() => title.current?.focus({ preventScroll: true })),
  });
  const { fase, ballot, busy, error } = vote;
  const isClosed = ballot?.status === "closed";
  const view = voteView({ fase, busy, isSample, isClosed, needsPeople: vote.needsPeople, isMixed: vote.isMixed, isUncertain: vote.isUncertain });
  const hasVotedHere = useRef(false);
  useEffect(() => {
    if (view === "lantern") hasVotedHere.current = true;
    if (view !== "up") return;
    if (hasVotedHere.current) tick([12, 70, 24]);
    // En este celular no queda qué eligió, ni en la memoria de la página.
    setOption(null);
    setPaper((before) => before && { option: 0, label: "" });
  }, [view]);

  if (view === "none") return null;
  const asked = ballot?.question ?? question;
  const options = ballot?.options ?? [];
  const result = `/votacion/${encodeURIComponent(vote.contrato ?? ballotId)}`;

  function choose(chosen: number) {
    setOption(chosen);
    vote.choose();
  }

  async function cast() {
    if (option === null && !vote.isUncertain) setNudge((n) => n + 1);
    else tick(14);
    if (option !== null) setPaper({ option, label: options[option]?.label ?? "" });
    await vote.vote(option);
  }

  const notice = view === "notice" ? NOTICES[fase] : undefined;
  const reasons = [
    ...(error ? [`voto.error.${error}`] : []),
    ...(vote.hadAnother ? ["voto.tarjeta.yaHabia"] : []),
    ...(REASONS[view === "notice" ? fase : view] ?? []),
  ];
  const missing = ballot ? ballot.minEnrolled - ballot.enrolled : 0;
  /** Los votos que se ven en el cielo: los que ya estaban y el de esta persona, si votó recién. */
  const votes = (ballot?.voted ?? 0) + (paper ? 1 : 0);
  // Los faroles de los demás están desde que se elige, sin verse: así tocar Votar no espera a que se armen.
  const hasSky = view === "choose" || view === "lantern" || view === "retry" || view === "up";
  /** Con el farol en la mano la pregunta ya cumplió. Para el lector de pantalla sigue siendo el título. */
  const isAsking = !(view === "lantern" || view === "retry" || view === "up" || view === "notice");
  const isle = <FlatMap look={island.look} places={island.places} inside={island.entered} waiting={waitingOf(island)} open />;
  const action = <VoteAction view={view} vote={vote} isSample={isSample} hasChoice={option !== null} result={result} onCast={() => void cast()} />;
  if (view === "won" && ballot) {
    return (
      <section id={`voto-${ballotId}`} className="vote result" data-view="closed" aria-label={asked}>
        <Scene tone="night" look={island.look} isle={isle} action={action}>
          <VoteWon ballot={ballot} title={title} />
        </Scene>
      </section>
    );
  }
  return (
    <section id={`voto-${ballotId}`} className="vote" data-view={view} aria-labelledby={`${id}-titulo`} aria-busy={busy !== null}>
      <Scene tone="night" look={island.look} isle={isle} action={action}>
        <SceneBar
          event={ballot?.event.name}
          aside={<VoteTrust first={reasons.map((key) => t(key, { min: ballot?.minEnrolled ?? 0 }))} isSample={isSample} contract={vote.contrato} href={result} />}
        />
        {/* El atardecer va encima del cielo de noche: cuando el voto sube, se va y quedan las estrellas. */}
        <i className="vote-dusk" />
        {hasSky && <VoteSky votes={ballot?.voted ?? 0} ballot={view === "choose" ? null : paper} lit={view === "up" ? 4 : lightOf(busy)} isUp={view === "up"} />}

        <h2 id={`${id}-titulo`} ref={title} tabIndex={-1} className={`vote-title a-la-vista${isAsking ? "" : " oculto-visual"}`} style={{ "--title": nameSize(asked, QUESTION_ROOM) } as CSSProperties}>
          {asked}
        </h2>
        {view === "choose" && <VoteFlags question={asked} options={options} chosen={option} onChoose={choose} nudge={nudge} />}
        {view === "join" && <VoteJoin options={options} isInsideApp={isInsideApp} />}
        {view === "account" && pollarKey && (
          <div className="vote-account">
            <AnotarConCuenta pollarKey={pollarKey} anotando={busy !== null} anotarme={vote.enrollMe} />
          </div>
        )}
        {view === "people" && <Big className="vote-big" value={missing} label={t(missing === 1 ? "voto.tarjeta.falta1" : "voto.tarjeta.faltan")} />}
        {view === "countdown" && vote.opensAt !== null && <VoteClock opensAt={vote.opensAt} onZero={vote.check} />}
        {view === "lantern" && (
          <p className="vote-line" role="status">
            {t(`voto.tarjeta.avance.${busy}`)}
            {vote.isSlow && <small>{t("voto.tarjeta.lento")}</small>}
          </p>
        )}
        {view === "up" && (
          <p className="vote-up" role="status">
            <strong>{t("voto.tarjeta.listo")}</strong> {t(isSecret(votes) ? "voto.tarjeta.listoNadie" : "voto.tarjeta.listoPocos")}
          </p>
        )}
        {notice && <p className="vote-notice">{t(notice)}</p>}
        {error && (
          <p className="vote-problem" role="alert">
            {t(shortErrorKey(error))}
          </p>
        )}
      </Scene>
    </section>
  );
}
