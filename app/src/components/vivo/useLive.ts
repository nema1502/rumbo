// Los números de la pantalla en vivo: se piden cada tres segundos mientras la pestaña está a la vista, y al volver a ella.
// Qué respuesta vale si la red se demora lo decide poll.ts.
import { useCallback, useEffect, useMemo, useState } from "react";
import { timeLimit } from "@/lib/time-limit.ts";
import type { LiveState } from "@/server/vivo.ts";
import { Poll, type Connection } from "./poll.ts";

export type { Connection } from "./poll.ts";

const POLL_MS = 3000;
/** Un pedido que tarda más que esto es que no hay señal. */
const TIMEOUT_MS = 10_000;

export interface Live {
  state: LiveState;
  connection: Connection;
  /** Pide los números ya, sin esperar el turno: después de cambiar algo. */
  refresh(): Promise<void>;
  expire(): void;
}

async function askLive(url: string): Promise<LiveState | "expired"> {
  const response = await fetch(url, { cache: "no-store", signal: timeLimit(TIMEOUT_MS) });
  if (response.status === 401) return "expired";
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as LiveState;
}

export function useLive(url: string, initial: LiveState): Live {
  const [state, setState] = useState(initial);
  const [connection, setConnection] = useState<Connection>("ok");
  const poll = useMemo(() => {
    const onConnection = (next: Connection) => setConnection((now) => (now === "expired" && next === "offline" ? now : next));
    return new Poll(() => askLive(url), { onState: setState, onConnection });
  }, [url]);

  useEffect(() => {
    const ask = () => {
      if (!document.hidden) void poll.tick();
    };
    const timer = setInterval(ask, POLL_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [poll]);

  const refresh = useCallback(() => poll.refresh(), [poll]);
  const expire = useCallback(() => setConnection("expired"), []);
  return { state, connection, refresh, expire };
}
