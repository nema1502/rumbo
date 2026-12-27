"use client";
// Cuánta gente ayudando va a hacer falta ese día, dicho mientras se arma: es lo que más se olvida.
import { useT } from "@/i18n/client.tsx";
import type { WorldPlan } from "@/world/types.ts";
import { helpersNeeded } from "../estimates.ts";
import { Tip } from "./Card.tsx";

export function HelpersTip({ plan }: { plan: WorldPlan }) {
  const t = useT();
  const { door, tables } = helpersNeeded(plan);
  const total = door + tables;
  const key = total === 1 ? "mundo.armar.gente.ayudaUna" : tables === 0 ? "mundo.armar.gente.ayudanPuerta" : "mundo.armar.gente.ayudan";
  return <Tip icon="people">{t(key, { total, puerta: door })}</Tip>;
}
