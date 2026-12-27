// Las horas del día para "El día otra vez": se piden recién cuando alguien las quiere ver, y de nuevo cada vez, porque el
// evento puede seguir andando.
import { useCallback, useEffect, useState } from "react";
import { replayOf, type DayLog, type Replay } from "@/world/replay.ts";

/** Cuánto se queda a la vista que no se pudo. */
const FAILED_MS = 6000;

export interface Day {
  replay: Replay | null;
  status: "ready" | "loading" | "failed";
  /** Trae las horas. Dice si se pudo. */
  load(): Promise<boolean>;
}

export function useDay(url: string, initial: DayLog | null): Day {
  const [replay, setReplay] = useState<Replay | null>(() => initial && replayOf(initial));
  const [status, setStatus] = useState<Day["status"]>("ready");
  useEffect(() => {
    if (status !== "failed") return;
    const timer = setTimeout(() => setStatus("ready"), FAILED_MS);
    return () => clearTimeout(timer);
  }, [status]);
  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      setReplay(replayOf((await response.json()) as DayLog));
      setStatus("ready");
      return true;
    } catch {
      setStatus("failed");
      return false;
    }
  }, [url]);
  return { replay, status, load };
}
