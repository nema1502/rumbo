"use client";
// Lo que la caja le pide al servidor, y lo que se acuerda mientras tanto. Si se corta la señal, la cuenta que se estaba
// armando no se pierde, y pedir el mismo cobro otra vez no hace dos. Si la página se recarga con un QR en pantalla, vuelve
// a ese QR.
import { useCallback, useEffect, useRef, useState } from "react";
import { EMPTY_BILL, billCents, isEmpty, keepKnown, type Bill } from "@/lib/cobros/cuenta.ts";
import { newRequestId, pedir } from "@/lib/cobros/pedir.ts";
import { TICKET_HEADER, isSettled, type ChargePhase, type Product } from "@/lib/cobros/reglas.ts";
import { paidSound, prepareSound } from "@/lib/cobros/sonido.ts";
import type { OpenCharge, Till } from "@/server/cobros/caja.ts";
import type { PhaseNow } from "@/server/cobros/pagar.ts";

const REFRESH_MS = 30_000;
/** Un poco más que lo que el servidor se queda esperando un cambio (api/pagar). */
const WAIT_TIMEOUT_MS = 28_000;
const RETRY_MS = 1500;

/** Un cobro en pantalla: con la hora en que entró, si ya entró. */
export type ShownCharge = OpenCharge & Partial<Pick<PhaseNow, "paidAt">>;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `ficha`: la que dio el servidor al abrir esta caja. Con ella, los errores de otra gente en el mismo wifi no la frenan. */
export function useCaja(codigo: string, ficha: string, initial: Till) {
  const [till, setTill] = useState(initial);
  const [bill, setBillState] = useState<Bill>(EMPTY_BILL);
  const [charge, setCharge] = useState<ShownCharge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** El celular del stand no logra preguntar en qué quedó el cobro. */
  const [offline, setOffline] = useState(false);
  const clientId = useRef<string | null>(null);
  const api = `/api/stand/${encodeURIComponent(codigo)}/caja`;
  const memory = `rumbo.caja.${initial.stand.id}`;

  const take = useCallback((next: Till) => {
    setTill(next);
    setBillState((now) => keepKnown(next.products, now));
  }, []);

  /** Manda algo a la caja. Devuelve lo que contestó, o null si no se pudo (el motivo queda en `error`). */
  const send = useCallback(
    async <A,>(body: Record<string, unknown>): Promise<A | null> => {
      setError(null);
      try {
        const { status, data } = await pedir<A & { error?: string; till?: Till }>(api, { body, timeoutMs: 15_000, headers: { [TICKET_HEADER]: ficha } });
        if (status === 200) {
          if (data.till) take(data.till);
          return data;
        }
        setError(status === 401 ? "codigo" : (data.error ?? "red"));
      } catch {
        setError("red");
      }
      return null;
    },
    [api, ficha, take],
  );

  const refresh = useCallback(async () => {
    try {
      const { status, data } = await pedir<{ till: Till }>(api, { timeoutMs: 15_000, headers: { [TICKET_HEADER]: ficha } });
      if (status === 200) take(data.till);
      else if (status === 401) setError("codigo");
    } catch {
      /* sin señal: queda lo último, y se vuelve a pedir */
    }
  }, [api, ficha, take]);

  useEffect(() => {
    const again = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(again, REFRESH_MS);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [refresh]);

  const close = useCallback(() => {
    setCharge(null);
    try {
      sessionStorage.removeItem(memory);
    } catch {
      /* no había nada */
    }
  }, [memory]);

  // Con un QR en pantalla, volver a cargar la página vuelve a ese QR, y con la cuenta que lo armó.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(memory) ?? "null") as { charge: ShownCharge; bill: Bill } | null;
      if (!saved?.charge.code) return;
      setBillState(saved.bill);
      setCharge(saved.charge);
    } catch {
      /* nada guardado que sirva */
    }
  }, [memory]);
  useEffect(() => {
    try {
      if (charge && charge.phase !== "paid") sessionStorage.setItem(memory, JSON.stringify({ charge, bill }));
      else if (charge) sessionStorage.removeItem(memory);
    } catch {
      /* sin lugar donde anotarlo */
    }
  }, [charge, bill, memory]);

  // Mientras espera, pregunta en qué anda ese cobro. El servidor contesta apenas cambia, así que no pregunta sin parar.
  const code = charge?.code;
  useEffect(() => {
    if (!code) return;
    let alive = true;
    const stop = new AbortController();
    void (async () => {
      let known: ChargePhase | "" = "";
      while (alive && !(known && isSettled(known))) {
        try {
          const url: string = `/api/pagar/${code}${known && `?desde=${known}`}`;
          const { status, data: next } = await pedir<PhaseNow>(url, { timeoutMs: WAIT_TIMEOUT_MS, stop: stop.signal });
          if (!alive) return;
          if (status === 404) return close();
          if (status !== 200) throw new Error(String(status));
          setOffline(false);
          if (next.phase === known) continue;
          known = next.phase;
          // La anuló otro celular del mismo stand.
          if (known === "cancelled") return close();
          setCharge((now) => (now?.code === code ? { ...now, ...next } : now));
          if (next.phase === "paid") {
            paidSound();
            void refresh();
          }
        } catch {
          if (!alive) return;
          setOffline(true);
          await sleep(RETRY_MS);
        }
      }
    })();
    return () => {
      alive = false;
      stop.abort();
      setOffline(false);
    };
  }, [code, refresh, close]);

  /** Arma el cobro. Si no contesta, tocar otra vez pide el mismo: el id cambia recién cuando salió o cuando cambia la cuenta. */
  const start = useCallback(
    async (what: Bill) => {
      if (busy) return;
      prepareSound();
      setBusy(true);
      clientId.current ??= newRequestId();
      const made = await send<{ charge: OpenCharge }>({ action: "charge", clientId: clientId.current, lines: what.lines, looseCents: what.looseCents, cents: billCents(till.products, what) });
      if (made) {
        clientId.current = null;
        setCharge(made.charge);
      } else void refresh();
      setBusy(false);
    },
    [busy, send, till.products, refresh],
  );

  const setBill = useCallback((next: Bill | ((now: Bill) => Bill)) => {
    clientId.current = null;
    setError(null);
    setBillState(next);
  }, []);

  /** Saca el QR de la pantalla. Si nadie lo pagó, lo anula; si justo lo están pagando, se queda a ver cómo termina. */
  const dismiss = useCallback(async () => {
    if (charge && !isSettled(charge.phase) && !(await send({ action: "cancel", code: charge.code }))) return;
    if (charge?.phase === "paid") setBillState(EMPTY_BILL);
    close();
  }, [charge, send, close]);

  /**
   * Sin señal, o con el pago en camino, no se puede anular ni saber si pagaron: se vuelve a la mesa con la cuenta vacía, para
   * no cobrar lo mismo dos veces. Si la pagaron, la venta aparece sola.
   */
  const leave = useCallback(() => {
    setError(null);
    setBillState(EMPTY_BILL);
    close();
  }, [close]);

  /** Lo mismo que venció, con un QR nuevo. */
  const again = useCallback(async () => {
    close();
    if (!isEmpty(bill)) await start(bill);
  }, [bill, start, close]);

  const saveProduct = useCallback((product: Omit<Product, "id"> & { id?: string }) => send({ action: "product", ...product }), [send]);
  const removeProduct = useCallback((id: string) => send({ action: "remove", id }), [send]);

  return { till, bill, setBill, charge, busy, error, setError, offline, start, dismiss, leave, again, saveProduct, removeProduct };
}
