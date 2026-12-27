"use client";
// La espera entre anotarse y votar, en un evento de verdad: unos minutos que se ven bajar. Por qué hace falta está en el "?".
import { useEffect, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { countdown } from "@/lib/voto/escena.ts";

export function VoteClock({ opensAt, onZero }: { opensAt: number; onZero: () => void }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  const left = countdown(opensAt, now);
  const isOver = left === null;
  useEffect(() => {
    if (isOver) return onZero();
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [isOver, onZero]);
  return (
    <div className="vote-clock">
      <p>{t("voto.tarjeta.enMinutos")}</p>
      {/* El lector de pantalla no lee cada segundo: la frase de arriba alcanza. */}
      <b data-dato role="timer" aria-live="off">
        {left ?? "0:00"}
      </b>
    </div>
  );
}
