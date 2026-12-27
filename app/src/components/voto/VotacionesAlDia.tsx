"use client";
// Las tarjetas de votación de una credencial abierta, al día solas: quien ya la tiene en el celular cuando el anfitrión
// dice "ya pueden votar" ve aparecer la votación sin recargar. Si ya entró y le falta votar, además lo dice un enlace
// arriba de todo, porque la tarjeta queda abajo del QR. Las cerradas se quedan, con el camino al resultado.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { readLocalVote } from "@/lib/voto/secretos.ts";
import { TarjetaVotacion } from "./TarjetaVotacion.tsx";
import "./voto.css";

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
  children: ReactNode;
}

export function VotacionesAlDia({ initial, passId, accessKey, checkedIn, pollarKey, children }: Props) {
  const t = useT();
  const [estado, setEstado] = useState({ checkedIn, ballots: initial });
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

  /** La primera abierta en la que esta credencial todavía no votó desde este navegador. */
  const buscarPendiente = useCallback(() => {
    const falta = estado.checkedIn ? estado.ballots.find((b) => b.status === "open" && !yaVoto(b.id, passId)) : undefined;
    setPendiente(falta?.id ?? null);
  }, [estado, passId]);
  useEffect(buscarPendiente, [buscarPendiente]);

  const enOrden = [...estado.ballots.filter((b) => b.status === "open"), ...estado.ballots.filter((b) => b.status === "closed")];
  return (
    <>
      {pendiente && (
        <a className="voto-aviso" href={`#voto-${pendiente}`}>
          {t("voto.tarjeta.hayAbierta")}
        </a>
      )}
      {children}
      {enOrden.map((b) => (
        <TarjetaVotacion key={b.id} ballotId={b.id} question={b.question} status={b.status} passId={passId} accessKey={accessKey} checkedIn={estado.checkedIn} pollarKey={pollarKey} onVoto={buscarPendiente} />
      ))}
    </>
  );
}

function yaVoto(ballotId: string, passId: string): boolean {
  try {
    return readLocalVote(window.localStorage, ballotId, passId)?.voted === true;
  } catch {
    return false;
  }
}
