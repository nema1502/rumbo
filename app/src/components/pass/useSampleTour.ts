"use client";
// La guía del evento de muestra, sin dibujarla: por dónde va la persona, y lo que hace falta para que haga los dos lados con un solo
// aparato. En otro evento el servidor no manda la guía, y acá no pasa nada.
import { useCallback, useEffect, useState, type RefObject } from "react";
import { useEstadoCredencial, useSeguirDeCerca } from "@/components/evento/CredencialAlDia.tsx";
import { useCardNews } from "@/components/world/path/card-news.ts";
import { lendPass, takeBackPass } from "@/lib/credencial-prestada.ts";
import { guideSteps, guideTable, isGuideOver, type GuideState, type GuideStep } from "@/lib/guia-muestra.ts";
import type { LiveGrant } from "@/lib/qr-live.ts";
import { readLocalVote } from "@/lib/voto/secretos.ts";

/** Lo que solo sabe este navegador: que votó, y que abrió el informe. */
interface Memory {
  voted: boolean;
  reportSeen: boolean;
}

const reportKey = (passId: string) => `rumbo.muestra.informe.${passId}`;

function readMemory(passId: string, ballotId: string | null | undefined): Memory {
  try {
    return {
      voted: Boolean(ballotId) && readLocalVote(localStorage, ballotId as string, passId)?.voted === true,
      reportSeen: localStorage.getItem(reportKey(passId)) !== null,
    };
  } catch {
    return { voted: false, reportSeen: false };
  }
}

export interface SampleTour {
  steps: readonly GuideStep[];
  isOver: boolean;
  /** Lo que se nombra en los pasos: qué se retira en la mesa, y cuánto paga el auspicio. */
  table: string;
  perPerson: number;
  /** Abrió el informe: es el último paso, y solo lo sabe este navegador. */
  seeReport: () => void;
}

/** Por dónde va la guía, o null si el evento no es el de muestra. */
export function useSampleTour(passId: string): SampleTour | null {
  const { checkedIn, benefits, guide, consulta } = useEstadoCredencial();
  const [memory, setMemory] = useState<Memory>({ voted: false, reportSeen: false });
  const ballot = guide?.ballot;
  // El voto lo anota la votación, que está más abajo: se lee apenas ella avisa que contó, y con cada consulta.
  const { vote } = useCardNews();
  useEffect(() => setMemory(readMemory(passId, ballot)), [passId, ballot, consulta, vote]);

  const seeReport = useCallback(() => {
    setMemory((before) => ({ ...before, reportSeen: true }));
    try {
      localStorage.setItem(reportKey(passId), "1");
    } catch {
      /* vale mientras la página esté abierta */
    }
  }, [passId]);

  if (!guide) return null;
  const steps = guideSteps(guide, { checkedIn, benefits, ...memory });
  return { steps, isOver: isGuideOver(steps), table: guideTable(guide.stations, benefits)?.name ?? "", perPerson: guide.sponsor?.perPerson ?? 0, seeReport };
}

interface LendOptions {
  eventId: string;
  name: string;
  grant: LiveGrant;
  accessKey: string;
}

/**
 * Le presta la credencial al escáner de este navegador (lib/credencial-prestada.ts) mientras está abierta: así una persona sola hace
 * los dos lados. Solo en el evento de muestra (`isSample`).
 */
export function useLendPass(isSample: boolean, { eventId, name, grant, accessKey }: LendOptions): void {
  const { benefits, gate = grant.gate } = useEstadoCredencial();
  const { passId } = grant;
  // Se presta con cada consulta y se devuelve solo al irse: si se devolviera entre una y otra, un escáner a la vista en otra
  // ventana creería que se cerró y prendería la cámara.
  useEffect(() => {
    if (!isSample) return;
    const lend = () => lendPass(localStorage, { eventId, passId, name, accessKey, benefits: benefits.map((b) => b.id), grant: { ...grant, ...(gate ? { gate } : {}) } });
    lend();
    window.addEventListener("pageshow", lend);
    return () => window.removeEventListener("pageshow", lend);
  }, [isSample, eventId, passId, name, accessKey, benefits, grant, gate]);
  useEffect(() => {
    if (!isSample) return;
    const takeBack = () => takeBackPass(localStorage, passId);
    window.addEventListener("pagehide", takeBack);
    return () => {
      window.removeEventListener("pagehide", takeBack);
      takeBack();
    };
  }, [isSample, passId]);
}

/** Con la escena a la vista y algo por pasar, la credencial se pone al día más seguido. */
export function useCloseFollow(isFollowing: boolean, scene: RefObject<HTMLElement | null>): void {
  const followClosely = useSeguirDeCerca();
  useEffect(() => {
    if (!isFollowing || !scene.current) return;
    const observer = new IntersectionObserver(([entry]) => followClosely(entry?.isIntersecting === true));
    observer.observe(scene.current);
    return () => {
      observer.disconnect();
      followClosely(false);
    };
  }, [isFollowing, followClosely, scene]);
}
