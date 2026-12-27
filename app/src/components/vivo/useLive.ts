// Los números de la pantalla en vivo: se piden cada tres segundos mientras la pestaña está a la vista, y al volver a ella.
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveState } from "@/server/vivo.ts";

const POLL_MS = 3000;
/** Un pedido que tarda más que esto es que no hay señal. */
const TIMEOUT_MS = 10_000;

/** La sesión vencida no se reintenta: hay que volver a entrar, o abrir el enlace nuevo. */
export type Connection = "ok" | "offline" | "expired";

export interface Live {
  state: LiveState;
  connection: Connection;
  /** Pide los números ya, sin esperar el turno: después de cambiar algo. */
  refresh(): Promise<void>;
  expire(): void;
}

export function useLive(url: string, initial: LiveState): Live {
  const [state, setState] = useState(initial);
  const [connection, setConnection] = useState<Connection>("ok");
  /** El último pedido que salió: si uno más viejo contesta después, no lo pisa. */
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 401) return setConnection("expired");
      if (!response.ok) throw new Error(String(response.status));
      const next = (await response.json()) as LiveState;
      if (turn !== latest.current) return;
      setState(next);
      setConnection("ok");
    } catch {
      if (turn === latest.current) setConnection((now) => (now === "expired" ? now : "offline"));
    }
  }, [url]);

  useEffect(() => {
    const ask = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(ask, POLL_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [refresh]);

  const expire = useCallback(() => setConnection("expired"), []);
  return { state, connection, refresh, expire };
}
