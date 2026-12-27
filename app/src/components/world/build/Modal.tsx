"use client";
// Una ventana encima de la isla, para lo que hay que resolver antes de seguir. Es un <dialog> del navegador: el foco no se
// escapa, Escape la cierra, y al cerrarse el foco vuelve a donde estaba.
import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";

/** Escape cierra la ventana y nada más: la ficha que quedó atrás sigue abierta, y ahí vuelve el foco. */
const keepInside = (event: KeyboardEvent) => event.stopPropagation();

export function Modal({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const t = useT();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  // Tocar afuera es tocar el propio dialog: lo de adentro lo cubre un div.
  const closeFromOutside = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  };
  return (
    <dialog className="build-modal" ref={dialog} aria-labelledby={titleId} onClose={onClose} onClick={closeFromOutside} onKeyDown={keepInside}>
      <div>
        <form method="dialog" className="build-modal-head">
          <h2 id={titleId}>{title}</h2>
          <button className="build-round" aria-label={t("mundo.armar.volverALaIsla")}>
            <Icon name="close" />
          </button>
        </form>
        {children}
      </div>
    </dialog>
  );
}
