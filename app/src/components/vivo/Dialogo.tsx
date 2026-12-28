"use client";
// Un diálogo sobre la pantalla en vivo, con lo que mira o maneja quien organiza. Siempre oscuro, para que no encandile en la
// sala. Se cierra con su cruz, con Escape o tocando afuera, y el foco vuelve solo al botón que lo abrió.
import { useId, type ReactNode, type Ref } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";

interface DialogoProps {
  ref: Ref<HTMLDialogElement>;
  titulo: string;
  onClose?(): void;
  children: ReactNode;
}

export function Dialogo({ ref, titulo, onClose, children }: DialogoProps) {
  const t = useT();
  const id = useId();
  return (
    <dialog
      ref={ref}
      className="viv-dialogo"
      data-light="night"
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="viv-dialogo-caja">
        <form method="dialog" className="viv-dialogo-cabeza">
          <h2 id={id}>{titulo}</h2>
          <button aria-label={t("mundo.vivo.cerrar")}>
            <Icon name="close" />
          </button>
        </form>
        {children}
      </div>
    </dialog>
  );
}
