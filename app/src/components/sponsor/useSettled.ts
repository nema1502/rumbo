"use client";
// Un botón que aparece donde recién había otro no escucha enseguida: el dedo que venía tocando no decide por algo que todavía no se leyó.
// Mientras tanto no se ve (`data-rests`).
import { useEffect, useState } from "react";

/** True cuando `what` ya lleva `ms` a la vista. Cada vez que cambia, empieza de nuevo. */
export function useSettled(what: string, ms: number): boolean {
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    if (ms === 0) return;
    const timer = setTimeout(() => setSeen(what), ms);
    return () => {
      clearTimeout(timer);
      setSeen(null);
    };
  }, [what, ms]);
  return ms === 0 || seen === what;
}
