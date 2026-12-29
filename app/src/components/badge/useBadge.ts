"use client";
// La insignia de esta credencial, que se pide sola: la persona no aprieta nada. Se empieza antes de que haga falta, porque la primera
// vez es una transacción de verdad y tarda. Sin la clave (la copia guardada en el celular) no se pide nada.
import { useCallback, useEffect, useRef, useState } from "react";
import type { BadgeView } from "@/lib/insignia.ts";
import { askBadge } from "./ask.ts";

/** Pasado esto se deja de insistir, sin decir nada. Al abrir la credencial encendida se prueba una vez más. */
export const PATIENCE_MS = 75_000;

export interface PassBadge {
  badge: BadgeView | null;
  /** Todavía puede llegar. */
  isComing: boolean;
  /** El sello ya cayó: si se vuelve a abrir la credencial, está pegado. */
  hasFallen: { current: boolean };
  /** Cambió: se la llevó o la borró (null). */
  keep: (badge: BadgeView | null) => void;
}

interface BadgeOptions {
  passId: string;
  accessKey: string;
  /** Ya se la puede pedir. */
  isWanted: boolean;
  /** La credencial encendida está a la vista. */
  isShown: boolean;
}

export function useBadge({ passId, accessKey, isWanted, isShown }: BadgeOptions): PassBadge {
  // undefined: todavía se puede pedir. null: ya no existe.
  const [badge, setBadge] = useState<BadgeView | null>();
  const [isTired, setTired] = useState(false);
  const hasFallen = useRef(false);
  const isAsking = accessKey !== "" && isWanted && badge === undefined && !isTired;

  useEffect(() => {
    if (!isAsking) return;
    let isGone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const until = Date.now() + PATIENCE_MS;
    const ask = async () => {
      const got = await askBadge(passId, accessKey);
      if (isGone) return;
      if (got.state === "ready") setBadge(got.badge);
      else if (got.state === "missing") setBadge(null);
      else if (got.state === "again" && Date.now() + got.again < until) timer = setTimeout(() => void ask(), got.again);
      else setTired(true);
    };
    void ask();
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [isAsking, passId, accessKey]);

  // Se cansó antes de que hiciera falta: ahora sí hace falta.
  useEffect(() => {
    if (isShown) setTired(false);
  }, [isShown]);

  const keep = useCallback((next: BadgeView | null) => setBadge(next), []);
  return { badge: badge ?? null, isComing: isAsking, hasFallen, keep };
}
