"use client";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { Aviso } from "@/components/ui.tsx";

type Answer = (token: string | null) => void;
type Api = {
  ready(callback: () => void): void;
  render(element: HTMLElement, options: Record<string, unknown>): string;
  remove(id: string): void;
};

// La página puede cambiar sin recargar el script y tener más de un formulario.
export function Turnstile({ siteKey, answer, pending = true }: { siteKey: string; answer: Answer; pending?: boolean }) {
  const t = useT();
  const lang = useLang();
  const container = useRef<HTMLDivElement>(null);
  const [api, setApi] = useState<Api>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!api) return;
    let active = true;
    let id: string | undefined;
    api.ready(() => {
      if (!active || !container.current) return;
      id = api.render(container.current, {
        sitekey: siteKey,
        language: lang,
        appearance: "interaction-only",
        "response-field": false,
        callback: (token: string) => {
          if (!active) return;
          setFailed(false);
          answer(token);
        },
        "expired-callback": () => active && answer(null),
        "error-callback": () => {
          if (!active) return;
          setFailed(true);
          answer(null);
        },
      });
    });
    return () => {
      active = false;
      if (id !== undefined) api.remove(id);
    };
  }, [api, lang, siteKey, answer]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setApi((window as Window & { turnstile?: Api }).turnstile)}
        onError={() => { setFailed(true); answer(null); }}
      />
      <div ref={container} />
      {failed && <Aviso tono="alerta">{t("turnstile.error")}</Aviso>}
      {!failed && pending && <span role="status">{t("turnstile.pending")}</span>}
    </>
  );
}

export function useTurnstile(siteKey: string | null) {
  const [token, setToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  return {
    widget: siteKey && <Turnstile key={attempt} siteKey={siteKey} answer={setToken} pending={!token} />,
    pending: Boolean(siteKey && !token),
    take() {
      if (!siteKey) return undefined;
      setToken(null);
      setAttempt(attempt + 1);
      return token ?? undefined;
    },
  };
}
