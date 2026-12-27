"use client";
// Lo que dice la credencial de su día, con lo último que contó cada tarjeta. Lo leen el camino (PassPath.tsx) y la escena
// (components/pass). No le pide nada al servidor.
import { useMemo } from "react";
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useCardNews } from "./card-news.ts";
import type { CardTopic, PassDay, PassPathData } from "./stops.ts";

const CARDS: readonly CardTopic[] = ["booths", "team", "vote"];

export function usePassDay({ booths, team, vote, isOver }: PassPathData): PassDay {
  const { checkedIn, benefits, visit } = useEstadoCredencial();
  const news = useCardNews();
  return useMemo(
    () => ({ checkedIn, isCounted: Boolean(visit), benefits, booths, team, vote, isOver, ...news, cards: CARDS.filter((topic) => topic in news) }),
    [checkedIn, visit, benefits, booths, team, vote, isOver, news],
  );
}
