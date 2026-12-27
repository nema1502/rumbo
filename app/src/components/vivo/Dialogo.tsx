"use client";
// Un diálogo sobre la pantalla en vivo, con lo que maneja quien organiza. Siempre oscuro, como las cifras. Se cierra con
// Escape o tocando afuera, y el foco vuelve solo al botón que lo abrió.
import { useId, type ReactNode, type Ref } from "react";

export function Dialogo({ ref, titulo, children }: { ref: Ref<HTMLDialogElement>; titulo?: string; children: ReactNode }) {
  const id = useId();
  return (
    <dialog
      ref={ref}
      className="viv-dialogo"
      data-light="night"
      aria-labelledby={titulo ? id : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="viv-dialogo-caja">
        {titulo && <h2 id={id}>{titulo}</h2>}
        {children}
      </div>
    </dialog>
  );
}
