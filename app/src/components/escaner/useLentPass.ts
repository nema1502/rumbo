"use client";
// Solo en el evento de muestra: la credencial de quien atiende, y si se la puede leer: porque sigue abierta en la otra pestaña, o
// porque el escáner la volvió a abrir en esta. Se pone al día sola: la persona va y viene entre las dos. Lo que la usa se dibuja
// solo en el navegador (loadSample, en Escaner.tsx), así que se mira ya en el primer dibujo.
import { useCallback, useEffect, useState } from "react";
import { isLent, knownPass, reopenPass, type LentPass, type SamplePass } from "@/lib/credencial-prestada.ts";

interface Seen {
  /** La última, abierta o no. */
  pass: SamplePass | null;
  /** La misma, si está abierta: con ella se arma su QR. */
  lent: LentPass | null;
}

export interface LentState extends Seen {
  /** La mira en este instante, para leerla. Si se cerró, o venció lo prestado, la vuelve a abrir. */
  look: () => Promise<LentPass | null>;
}

function see(eventId: string): Seen {
  const pass = knownPass(eventId);
  return { pass, lent: isLent(pass) ? pass : null };
}

export function useLentPass(eventId: string): LentState {
  // Se recuerda lo que se vio, y no se le mira la hora en cada dibujo: si vence con la mira abierta, no se vacía ni prende la cámara.
  const [seen, setSeen] = useState(() => see(eventId));
  const look = useCallback(async () => {
    await reopenPass(eventId);
    const now = see(eventId);
    // Lo mismo que ya se sabía no vuelve a dibujar nada.
    setSeen((before) => (JSON.stringify(before) === JSON.stringify(now) ? before : now));
    return now.lent;
  }, [eventId]);

  useEffect(() => {
    const follow = () => {
      if (!document.hidden) void look();
    };
    window.addEventListener("storage", follow);
    document.addEventListener("visibilitychange", follow);
    return () => {
      window.removeEventListener("storage", follow);
      document.removeEventListener("visibilitychange", follow);
    };
  }, [look]);

  return { ...seen, look };
}
