"use client";
// Las votaciones de una credencial abierta, al día solas: quien ya la tiene en el celular cuando el anfitrión dice "ya
// pueden votar" las ve aparecer sin recargar, cada una en su escena, abajo de la credencial. Si ya entró y le falta votar, además
// sale el botón al pie de la credencial, salvo que ahí ya haya otro. Las cerradas se quedan, con el camino al resultado. Y si
// se anotó en una y el servidor deja de nombrarla, sigue ahí: que desaparezca sería perder el voto sin enterarse.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTellPath } from "@/components/world/path/card-news.ts";
import { voteOf } from "@/components/world/path/from-cards.ts";
import type { VoteNow } from "@/components/world/path/stops.ts";
import type { EventCoverData } from "@/components/world/cover/event-island.ts";
import { useT } from "@/i18n/client.tsx";
import { readLocalVote, waitingBallots } from "@/lib/voto/secretos.ts";
import { TarjetaVotacion } from "./TarjetaVotacion.tsx";
import "./vote.css";

const REFRESCO_MS = 30_000;

interface Votacion {
  id: string;
  question: string;
  status: "open" | "closed";
}

interface Props {
  initial: Votacion[];
  passId: string;
  accessKey: string;
  checkedIn: boolean;
  pollarKey: string | null;
  /** El mundo del evento. Undefined si no se pudo leer, o si la votación se abrió con la credencial ya en pantalla. */
  island?: EventCoverData;
  muestra?: true;
  children: ReactNode;
}

export function VotacionesAlDia({ initial, passId, accessKey, checkedIn, pollarKey, island, muestra, children }: Props) {
  const t = useT();
  const [estado, setEstado] = useState({ checkedIn, ballots: initial });
  /** En las que ya no hay nada que hacer desde acá: votó recién, o se anotó desde otro navegador. */
  const [resueltas, setResueltas] = useState<string[]>([]);
  const [pendiente, setPendiente] = useState<string | null>(null);

  const traer = useCallback(async () => {
    if (document.hidden) return;
    try {
      const res = await fetch(`/api/pase/${encodeURIComponent(passId)}/votacion?k=${encodeURIComponent(accessKey)}`, { cache: "no-store" });
      if (res.ok) setEstado((await res.json()) as { checkedIn: boolean; ballots: Votacion[] });
    } catch {
      /* sin conexión: queda lo último, y se vuelve a preguntar */
    }
  }, [passId, accessKey]);

  useEffect(() => {
    const revisar = () => void traer();
    const timer = setInterval(revisar, REFRESCO_MS);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, [traer]);

  // Lo guardado en el navegador se mira recién acá: el servidor no lo conoce.
  const [anotadas, setAnotadas] = useState<Votacion[]>([]);
  const [paraElCamino, setParaElCamino] = useState<VoteNow>();
  useEffect(() => {
    // Se suman y no se sacan: la que acaba de votar también se queda a la vista.
    setAnotadas((antes) => [...antes, ...sinVotar(passId).filter((a) => !antes.some((b) => b.id === a.id))]);
    const falta = estado.checkedIn ? estado.ballots.find((b) => b.status === "open" && !resueltas.includes(b.id) && !yaVoto(b.id, passId)) : undefined;
    setPendiente(falta?.id ?? null);
    setParaElCamino(voteOf(estado.ballots, { hasVoted: (id) => yaVoto(id, passId), isSettled: (id) => resueltas.includes(id) }));
  }, [estado, resueltas, passId]);
  useTellPath("vote", paraElCamino);

  const calladas = anotadas.filter((a) => !estado.ballots.some((b) => b.id === a.id));
  const enOrden = [...estado.ballots.filter((b) => b.status === "open"), ...calladas, ...estado.ballots.filter((b) => b.status === "closed")];
  return (
    <>
      {children}
      {pendiente && !muestra && (
        // En el evento de muestra el paso que sigue ya lo dice la credencial.
        <button type="button" className="boton boton-primario vote-call" onClick={() => document.getElementById(`voto-${pendiente}`)?.scrollIntoView({ behavior: "smooth" })}>
          {t("voto.tarjeta.votar")}
        </button>
      )}
      {enOrden.map((b) => (
        <TarjetaVotacion
          key={b.id}
          ballotId={b.id}
          question={b.question}
          status={b.status}
          passId={passId}
          accessKey={accessKey}
          checkedIn={estado.checkedIn}
          pollarKey={pollarKey}
          island={island}
          muestra={muestra}
          onResuelta={() => setResueltas((antes) => [...antes, b.id])}
        />
      ))}
    </>
  );
}

/** En las que se anotó desde este navegador y todavía no votó. */
function sinVotar(passId: string): Votacion[] {
  try {
    return waitingBallots(window.localStorage, passId).map((b) => ({ ...b, status: "open" }));
  } catch {
    return [];
  }
}

function yaVoto(ballotId: string, passId: string): boolean {
  try {
    return readLocalVote(window.localStorage, ballotId, passId)?.voted === true;
  } catch {
    return false;
  }
}
