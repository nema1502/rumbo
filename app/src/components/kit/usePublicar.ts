// Publicar, paso a paso: pide los pasos a /api/admin/<evento>/publicar uno tras otro, y cada uno prepara una credencial. Si uno
// falla, reintenta solo un par de veces y después se detiene. Si otro paso está corriendo (otra pestaña), espera su turno.
// Un borrador arranca solo únicamente con autoStart (se llegó desde "Publicar", publicar-pedido.ts): un enlace de otro sitio no
// publica nada.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PublishFailure, PublishProgress } from "@/server/kit/publicar.ts";

/** Cuántas veces seguidas se reintenta solo un paso que falló antes de detenerse. */
const AUTO_RETRIES = 2;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Por qué se detuvo. Cada uno tiene su frase y su salida en Publicando.tsx. */
export type Problema = "fallo" | "borrador" | "tope" | "fecha" | "pasada" | "sesion" | "red";
const POR_MOTIVO: Partial<Record<PublishFailure | "past_date" | "network_unavailable", Problema>> = { too_many_contracts: "tope", gate_date: "fecha", past_date: "pasada", network_unavailable: "red" };

interface Publicacion {
  avance: PublishProgress;
  problema: Problema | null;
  /** Un paso está en camino. */
  corriendo: boolean;
  /** Si ya se pidió algún paso: sin autoStart, la pantalla espera el botón. */
  empezado: boolean;
  seguir(): Promise<void>;
}

const pendiente = ({ published, done, total }: PublishProgress) => !published || done < total;

export function usePublicar(slug: string, initial: PublishProgress, autoStart: boolean, chain?: "stellar" | "solana"): Publicacion {
  const [avance, setAvance] = useState(initial);
  const [problema, setProblema] = useState<Problema | null>(null);
  const [corriendo, setCorriendo] = useState(false);
  const [empezado, setEmpezado] = useState(autoStart);
  const vivo = useRef(true);
  const enCurso = useRef(false);

  const seguir = useCallback(async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    setEmpezado(true);
    setCorriendo(true);
    setProblema(null);
    let fallos = 0;
    try {
      while (vivo.current) {
        const res = await fetch(`/api/admin/${encodeURIComponent(slug)}/publicar`, { method: "POST", cache: "no-store", headers: chain ? { "x-rumbo-chain": chain } : undefined }).catch(() => null);
        if (res?.ok) {
          fallos = 0;
          const actual = (await res.json()) as PublishProgress;
          if (vivo.current) setAvance(actual);
          if (!pendiente(actual)) return;
          continue;
        }
        // Otro paso de este evento está corriendo (otra pestaña, o el anterior que todavía no soltó el turno): se espera.
        if (res?.status === 409) {
          await sleep(1500);
          continue;
        }
        if (res?.status === 401) return setProblema("sesion");
        if (res?.status === 422) {
          const { error } = (await res.json().catch(() => ({}))) as { error?: PublishFailure | "past_date" | "network_unavailable" };
          return setProblema((error && POR_MOTIVO[error]) ?? "borrador");
        }
        if (++fallos > AUTO_RETRIES) return setProblema("fallo");
        await sleep(2000 * fallos);
      }
    } finally {
      enCurso.current = false;
      if (vivo.current) setCorriendo(false);
    }
  }, [slug, chain]);

  useEffect(() => {
    vivo.current = true;
    if (autoStart && pendiente(initial)) void seguir();
    return () => {
      vivo.current = false;
    };
    // Una sola vez al abrir: después lo maneja "Reintentar".
  }, []);
  return { avance, problema, corriendo, empezado, seguir };
}
