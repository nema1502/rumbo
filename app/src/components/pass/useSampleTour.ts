"use client";
// La guía del evento de muestra, sin dibujarla: por dónde va la persona, y lo que hace falta para que haga los dos lados con un solo
// aparato, aunque su navegador tenga una sola pestaña. En otro evento el servidor no manda la guía, y acá no pasa nada.
import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import { useEstadoCredencial, useSeguirDeCerca } from "@/components/evento/CredencialAlDia.tsx";
import { useCardNews } from "@/components/world/path/card-news.ts";
import { browserStore, keeps } from "@/lib/browser-store.ts";
import { RENEW_MS, arrivePass, leavePass, lendPass, renewPass, takeBackPass } from "@/lib/credencial-prestada.ts";
import { guideSteps, guideTable, isGuideOver, type GuideState, type GuideStep, type GuideStepId } from "@/lib/guia-muestra.ts";
import type { LiveGrant } from "@/lib/qr-live.ts";
import type { PassLink } from "@/lib/station-code.ts";
import { readLocalVote } from "@/lib/voto/secretos.ts";

/** Lo que solo sabe este navegador: que votó, y que abrió el informe. */
interface Memory {
  voted: boolean;
  reportSeen: boolean;
}

const NOTHING_YET: Memory = { voted: false, reportSeen: false };
const reportKey = (passId: string) => `rumbo.muestra.informe.${passId}`;

function readMemory(passId: string, ballotId: string | null | undefined): Memory {
  const store = browserStore();
  if (!store) return NOTHING_YET;
  try {
    return { voted: Boolean(ballotId) && readLocalVote(store, ballotId as string, passId)?.voted === true, reportSeen: store.getItem(reportKey(passId)) !== null };
  } catch {
    return NOTHING_YET;
  }
}

export interface SampleTour {
  steps: readonly GuideStep[];
  isOver: boolean;
  /** Lo que se nombra en los pasos: qué se retira en la mesa, y cuánto paga el auspicio. */
  table: string;
  perPerson: number;
  /** Va a ver el informe: es el último paso, y solo lo sabe este navegador. */
  seeReport: () => void;
}

/** Por dónde va la guía, o null si el evento no es el de muestra. */
export function useSampleTour({ passId, accessKey }: PassLink): SampleTour | null {
  const { checkedIn, benefits, guide, consulta } = useEstadoCredencial();
  const [memory, setMemory] = useState(NOTHING_YET);
  const ballot = guide?.ballot;
  // El voto lo anota la votación, que está más abajo: se lee apenas ella avisa que contó, y con cada consulta.
  const { vote } = useCardNews();
  useEffect(() => {
    const { voted, reportSeen } = readMemory(passId, ballot);
    setMemory((before) => ({ voted, reportSeen: reportSeen || before.reportSeen }));
  }, [passId, ballot, consulta, vote]);

  const noteReport = useCallback(() => {
    setMemory((before) => ({ ...before, reportSeen: true }));
    try {
      browserStore()?.setItem(reportKey(passId), "1");
    } catch {
      /* vale mientras la página esté abierta */
    }
  }, [passId]);
  // Cuenta cuando la credencial se tapa, y no con el toque: en una sola pestaña sigue a la vista mientras el informe carga, y ahí se
  // prendía la última luz y se veía el final antes de tiempo.
  const seeReport = useCallback(() => document.addEventListener("visibilitychange", noteReport, { once: true }), [noteReport]);

  const [isForgetful, setForgetful] = useState(false);
  const isSample = guide !== undefined;
  useEffect(() => {
    if (!isSample) return;
    setForgetful(!keeps(browserStore()));
    // Está a la vista: la abrió recién, volvió en esta misma pestaña, o se cerró la que tenía adelante. Si venía del informe ya lo vio,
    // aunque el navegador no haya podido anotarlo. Lo que quedó de otra credencial no le toca a esta.
    const arrive = () => {
      if (!document.hidden && arrivePass(passId) === "report") noteReport();
    };
    arrive();
    document.addEventListener("visibilitychange", arrive);
    return () => document.removeEventListener("visibilitychange", arrive);
  }, [isSample, passId, noteReport]);

  if (!guide) return null;
  // Donde no se guarda nada no se puede votar: la guía sigue sin ese paso.
  const steps = guideSteps(isForgetful ? { ...guide, ballot: null } : guide, { checkedIn, benefits, ...memory }, { passId, accessKey });
  return { steps, isOver: isGuideOver(steps), table: guideTable(guide.stations, benefits)?.name ?? "", perPerson: guide.sponsor?.perPerson ?? 0, seeReport };
}

interface LendOptions {
  eventId: string;
  name: string;
  character?: string | null;
  grant: LiveGrant;
  accessKey: string;
}

/**
 * Le presta la credencial al escáner de este navegador (lib/credencial-prestada.ts) mientras está abierta: así una persona sola hace
 * los dos lados. Solo en el evento de muestra (`isSample`). Devuelve lo que se llama al salir por un botón de la guía: si el auspicio o
 * el informe se abren en esta misma pestaña, tienen que saber a cuál volver. Al escáner se lo dice su enlace.
 */
export function useLendPass(isSample: boolean, { eventId, name, character, grant, accessKey }: LendOptions): (by: GuideStepId) => void {
  const { benefits, gate = grant.gate } = useEstadoCredencial();
  const { passId } = grant;
  const pass = useMemo(
    () => ({ eventId, passId, name, character, accessKey, benefits: benefits.map((b) => b.id), grant: { ...grant, ...(gate ? { gate } : {}) } }),
    [eventId, passId, name, character, accessKey, benefits, grant, gate],
  );
  // Se presta con cada consulta y se devuelve solo al irse: si se devolviera entre una y otra, un escáner a la vista en otra
  // ventana creería que se cerró y prendería la cámara.
  useEffect(() => {
    if (!isSample) return;
    const lend = () => lendPass(browserStore(), pass);
    lend();
    window.addEventListener("pageshow", lend);
    // Tapada no le pregunta nada al servidor: sin esto, lo prestado vencería con la credencial todavía abierta.
    const timer = setInterval(() => renewPass(browserStore(), pass), RENEW_MS);
    return () => {
      window.removeEventListener("pageshow", lend);
      clearInterval(timer);
    };
  }, [isSample, pass]);
  useEffect(() => {
    if (!isSample) return;
    const takeBack = () => takeBackPass(browserStore(), passId);
    window.addEventListener("pagehide", takeBack);
    return () => {
      window.removeEventListener("pagehide", takeBack);
      takeBack();
    };
  }, [isSample, passId]);
  return useCallback((by) => (isSample && (by === "sponsor" || by === "report") ? leavePass(pass, by) : undefined), [isSample, pass]);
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
