"use client";
// Vuelve a pedir la página cada tanto mientras está a la vista, para un número que cambia solo.
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function Refrescar({ cadaMs }: { cadaMs: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, cadaMs);
    return () => clearInterval(timer);
  }, [router, cadaMs]);
  return null;
}
