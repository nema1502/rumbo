"use client";
// Solo en el evento de muestra: la última credencial de este navegador, y si sigue abierta en la otra pestaña. Se pone al día sola:
// la persona va y viene entre las dos. Lo que la usa se dibuja solo en el navegador (loadSample, en Escaner.tsx), así que se mira
// ya en el primer dibujo.
import { useCallback, useEffect, useState } from "react";
import { isLent, lastPass, type LentPass, type SamplePass } from "@/lib/credencial-prestada.ts";

function read(eventId: string): SamplePass | null {
  try {
    return lastPass(localStorage, eventId);
  } catch {
    return null;
  }
}

export interface LentState {
  /** La última, abierta o no. */
  pass: SamplePass | null;
  /** La misma, si está abierta: con ella se arma su QR. */
  lent: LentPass | null;
  /** La mira en este instante, para leerla: se pudo cerrar recién. */
  look: () => LentPass | null;
}

export function useLentPass(eventId: string): LentState {
  const [pass, setPass] = useState(() => read(eventId));
  const look = useCallback(() => {
    const last = read(eventId);
    // Lo mismo que ya se sabía no vuelve a dibujar nada.
    setPass((before) => (JSON.stringify(before) === JSON.stringify(last) ? before : last));
    return isLent(last) ? last : null;
  }, [eventId]);

  useEffect(() => {
    window.addEventListener("storage", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.removeEventListener("storage", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [look]);

  return { pass, lent: isLent(pass) ? pass : null, look };
}
