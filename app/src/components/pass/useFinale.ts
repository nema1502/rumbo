"use client";
// El final: la credencial encendida (glow/), que tapa la escena. En el evento de muestra se abre sola cuando la última luz cierra el
// aro, y es lo que queda. En los demás la abre la persona para compartirla, y se cierra al volver al QR.
import { useCallback, useEffect, useState } from "react";
import { whenWatched } from "@/components/scene/camera.ts";

/** Lo que se ve el aro cerrado antes de que todo se encienda. */
const RING_CLOSES_MS = 1100;

interface Finale {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

export function useFinale(isOver: boolean): Finale {
  const [isEarned, setEarned] = useState(false);
  const [isAsked, setAsked] = useState(false);
  // El último paso se hace en otra pestaña: el final espera a que la persona vuelva a esta.
  useEffect(() => (isOver ? whenWatched(RING_CLOSES_MS, () => setEarned(true)) : undefined), [isOver]);
  const open = useCallback(() => setAsked(true), []);
  const close = useCallback(() => setAsked(false), []);
  return { isOpen: isEarned || isAsked, open, close };
}
