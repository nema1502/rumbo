"use client";
// Lo que se abre con un toque y se cierra con otro, con Escape o tocando afuera. Es un <details> del navegador: anda aunque el
// JavaScript no haya llegado, y el lector de pantalla ya sabe qué es.
import type { KeyboardEvent, ReactNode } from "react";

interface PopProps {
  /** Lo que lee el lector de pantalla en el botón. */
  label: string;
  /** Lo que se ve en el botón redondo. */
  icon: ReactNode;
  className: string;
  children: ReactNode;
}

export function Pop({ label, icon, className, children }: PopProps) {
  const closeWithEscape = (event: KeyboardEvent<HTMLDetailsElement>) => {
    const pop = event.currentTarget;
    if (event.key !== "Escape" || !pop.open) return;
    pop.open = false;
    pop.querySelector("summary")?.focus();
  };
  return (
    <details className={`pop ${className}`} onKeyDown={closeWithEscape}>
      <summary aria-label={label}>{icon}</summary>
      <div className="pop-body llegan">{children}</div>
    </details>
  );
}
