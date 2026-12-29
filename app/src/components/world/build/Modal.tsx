"use client";
// Una ventana encima de la isla: algo que hay que resolver antes de seguir, o la credencial de muestra. Es un <dialog> del
// navegador: el foco no se escapa, Escape la cierra, y al cerrarse el foco vuelve a donde estaba.
import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { openDialog } from "@/lib/open-dialog.ts";
import { Icon } from "@/world/icons.tsx";

/** Escape cierra la ventana y nada más: la ficha que quedó atrás sigue abierta, y ahí vuelve el foco. */
const keepInside = (event: KeyboardEvent) => event.stopPropagation();

interface ModalProps {
  title: string;
  onClose(): void;
  /** Sin tarjeta ni título a la vista: lo de adentro ya es un objeto, y se muestra solo. */
  isBare?: boolean;
  children: ReactNode;
}

export function Modal({ title, onClose, isBare = false, children }: ModalProps) {
  const t = useT();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => openDialog(dialog.current), []);
  // Tocar afuera es tocar el propio dialog: lo de adentro lo cubre un div.
  const closeFromOutside = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  };
  return (
    <dialog className="build-modal" data-bare={isBare || undefined} ref={dialog} aria-labelledby={titleId} onClose={onClose} onClick={closeFromOutside} onKeyDown={keepInside}>
      <div>
        <form method="dialog" className="build-modal-head">
          <h2 id={titleId} className={isBare ? "oculto-visual" : undefined}>
            {title}
          </h2>
          <button className="build-close" aria-label={t("mundo.armar.volverALaIsla")}>
            <Icon name="close" />
          </button>
        </form>
        {children}
      </div>
    </dialog>
  );
}
