"use client";
// La persona de la escena, en grande: la misma figura de la credencial encendida, que se toca para vestirla. Donde no se puede cambiar es la
// misma, y no se toca. Llega ya dibujada con la página, así que nadie baja sus trazos para mostrar un QR.
import type { ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { useOwnCharacter } from "./OwnCharacter.tsx";
import "./own-person.css";

/** Una percha: ahí se cambia la ropa. */
export const Hanger = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9.6 6.4A2.4 2.4 0 1 1 12 8.8v1.9M12 10.7 3.6 16.4c-1.1.8-.6 2.4.7 2.4h15.4c1.3 0 1.8-1.6.7-2.4z" />
  </svg>
);

/** La otra puerta al ropero, escrita: para quien no se imagina que a la persona se la puede tocar. */
export function DressButton({ className }: { className?: string }) {
  const t = useT();
  const own = useOwnCharacter();
  if (!own) return null;
  return (
    <button type="button" className={className} aria-haspopup="dialog" onPointerEnter={own.warm} onFocus={own.warm} onClick={() => own.open(document.querySelector(".own-person") ?? document.body)}>
      {t("personaje.abrir")}
    </button>
  );
}

interface OwnPersonProps {
  /** Su figura (GlowPerson), ya dibujada. */
  figure: ReactNode;
  /** Cuántas luces de su resplandor están prendidas, de 0 a 4. Salen de lo que hizo: nunca de adorno. */
  glow?: 0 | 1 | 2 | 3 | 4;
  /** Llegó al evento: la ropa le vuela y se asienta. */
  hasArrived?: boolean;
  /** Mientras cruza el puente todavía no se la toca. */
  isBusy?: boolean;
  className?: string;
}

export function OwnPerson({ figure, glow = 0, hasArrived = false, isBusy = false, className = "" }: OwnPersonProps) {
  const t = useT();
  const own = useOwnCharacter();
  const seen = { className: `own-person ${className}`, "data-glow": glow, "data-arrived": hasArrived || undefined };
  if (!own) return <div {...seen}>{figure}</div>;
  const { figure: worn, open, warm } = own;
  return (
    <button type="button" {...seen} data-dressed={worn ? true : undefined} disabled={isBusy} aria-label={t("personaje.abrir")} aria-haspopup="dialog" onPointerEnter={warm} onFocus={warm} onClick={(event) => open(event.currentTarget)}>
      {worn ?? figure}
      <i className="own-mark">
        <Hanger />
      </i>
    </button>
  );
}
