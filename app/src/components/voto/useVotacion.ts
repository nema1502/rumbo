"use client";
// Lee una votación y la vuelve a pedir mientras está abierta y la pestaña está a la vista.
import { useCallback, useEffect, useState } from "react";
import { fetchBallot } from "@/lib/voto/pedidos.ts";
import type { BallotView } from "@/lib/voto/tipos.ts";

export function useVotacion(id: string, initial: BallotView | null, everyMs: number) {
  const [ballot, setBallot] = useState(initial);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await fetchBallot(id);
      if (next) setBallot(next);
      setFailed(!next);
    } catch {
      setFailed(true);
    }
  }, [id]);

  const open = ballot?.status !== "closed";
  useEffect(() => {
    if (!open) return;
    const alVolver = () => {
      if (!document.hidden) void refresh();
    };
    if (!initial) void refresh();
    const timer = setInterval(alVolver, everyMs);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [open, initial, refresh, everyMs]);

  return { ballot, failed, refresh };
}
