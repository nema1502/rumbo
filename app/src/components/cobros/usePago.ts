"use client";
// Lo que hace el celular de quien leyó el QR: buscar su credencial de este evento, firmar y pagar. Si la señal se corta en
// el medio, vuelve a pedir lo mismo hasta saber cómo terminó: la cuenta se cobra una sola vez, y mientras no se sepa no se
// dice que sí ni que no. Qué pantalla corresponde lo decide lib/cobros/pantalla.ts.
import { useCallback, useEffect, useRef, useState } from "react";
import { forgetBill, passesHere, type PhonePass } from "@/lib/cobros/este-celular.ts";
import { proveLook, provePay } from "@/lib/cobros/firma.ts";
import { pedir } from "@/lib/cobros/pedir.ts";
import { afterPay, firstScreen, retryIn, screenOf, type PayProblem, type PayScreen } from "@/lib/cobros/pantalla.ts";
import type { Look, Receipt } from "@/server/cobros/pagar.ts";
import type { BillView } from "@/server/cobros/vista.ts";

/** Más que lo que tarda el servidor en saber cómo terminó un pago, en el peor caso. */
const PAY_TIMEOUT_MS = 90_000;
const LOOK_TIMEOUT_MS = 12_000;
/** Con la pantalla abierta, cada tanto se mira si la cuenta venció o la tomó otra persona. */
const RECHECK_MS = 25_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function usePago(view: BillView | null) {
  const code = view?.code ?? "";
  const [screen, setScreen] = useState<PayScreen>(() => firstScreen(view?.phase ?? null));
  const [look, setLook] = useState<Look | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [problem, setProblem] = useState<PayProblem | null>(null);
  /** El comprobante llegó recién, con el toque: el sello cae. Al volver a abrirlo ya está puesto. */
  const [fresh, setFresh] = useState(false);
  const passes = useRef<PhonePass[] | null>(null);
  const alive = useRef(true);
  /** Mientras se paga nadie más cambia la pantalla. */
  const paying = useRef(false);

  const post = useCallback(<A,>(body: unknown, timeoutMs: number) => pedir<A>(`/api/pagar/${code}`, { body, timeoutMs }), [code]);

  /** Se presenta con las credenciales de este celular. Null si no contestó. */
  const ask = useCallback(async (): Promise<Look | null> => {
    passes.current ??= await passesHere().catch(() => []);
    const proofs = await Promise.all(passes.current.map((pass) => proveLook(pass, code)));
    try {
      const { status, data } = await post<Look>({ action: "look", proofs }, LOOK_TIMEOUT_MS);
      return status === 200 ? data : null;
    } catch {
      return null;
    }
  }, [code, post]);

  const show = useCallback((next: Look) => {
    // Se abrió con un pago a medias que al final no entró: la cuenta volvió a esperar, y hay que traer qué era.
    if (!view?.bill && (next.phase === "open" || next.phase === "seen")) return window.location.reload();
    setLook(next);
    if (next.receipt) setReceipt(next.receipt);
    setScreen(screenOf(next));
  }, [view?.bill]);

  /** Manda el pago hasta que alguien conteste cómo terminó. */
  const send = useCallback(
    async (pass: PhonePass, cents: number) => {
      const proof = await provePay(pass, code, cents);
      for (let attempt = 0; alive.current; attempt++) {
        let error: string | null = null;
        try {
          const { data } = await post<{ receipt?: Receipt; error?: string }>({ action: "pay", proof }, PAY_TIMEOUT_MS);
          if (!alive.current) return;
          if (data.receipt) {
            setFresh(true);
            setReceipt(data.receipt);
            setScreen("paid");
            navigator.vibrate?.(60);
            return;
          }
          error = data.error ?? null;
        } catch {
          if (!alive.current) return;
        }
        const next = afterPay(error);
        setProblem(next.problem ?? null);
        setScreen(next.screen);
        if (next.screen !== "waiting") return;
        await sleep(retryIn(attempt));
      }
    },
    [code, post],
  );

  const pay = useCallback(async () => {
    const pass = passes.current?.find((p) => p.passId === look?.passId);
    if (!pass || !view?.bill || paying.current) return;
    paying.current = true;
    setProblem(null);
    setScreen("paying");
    await send(pass, view.bill.cents);
    paying.current = false;
  }, [look?.passId, send, view?.bill]);

  const decline = useCallback(async () => {
    const pass = passes.current?.find((p) => p.passId === look?.passId);
    if (pass) await post({ action: "decline", proof: await proveLook(pass, code) }, LOOK_TIMEOUT_MS).catch(() => undefined);
  }, [code, look?.passId, post]);

  useEffect(() => {
    alive.current = true;
    if (!view) return;
    forgetBill();
    let stopped = false;
    void (async () => {
      for (let attempt = 0; !stopped; attempt++) {
        const next = await ask();
        if (stopped || paying.current) return;
        if (next) {
          show(next);
          // Un pago que ya había salido (se recargó la página): se espera a que termine y se muestra.
          if (screenOf(next) !== "paying") return;
        }
        await sleep(retryIn(attempt));
      }
    })();
    return () => {
      stopped = true;
      alive.current = false;
    };
  }, [view, ask, show]);

  // La cuenta puede vencer, o tomarla otra persona, mientras se la mira.
  useEffect(() => {
    if (screen !== "ready" && screen !== "no_pass") return;
    const again = async () => {
      if (document.hidden) return;
      // Pudo abrir su credencial en otra pestaña y volver.
      if (screen === "no_pass") passes.current = null;
      const next = await ask();
      if (next && alive.current && !paying.current) show(next);
    };
    const timer = setInterval(() => void again(), RECHECK_MS);
    const back = () => void again();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [screen, ask, show]);

  /** Volvió a mirarla después de decir que no: el stand se entera de nuevo. */
  const lookAgain = useCallback(async () => {
    const next = await ask();
    if (next && alive.current && !paying.current) show(next);
  }, [ask, show]);

  const passHref = passes.current?.find((p) => p.passId === (look?.passId ?? null))?.href ?? null;
  return { screen, look, receipt, problem, fresh, passHref, pay, decline, lookAgain };
}
