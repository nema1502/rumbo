"use client";
// La imagen, a la vista antes de que salga: se comparte con el menú del celular o, donde no lo hay, se guarda.
import { useEffect, useRef } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";

interface StoryDialogProps {
  sheet: HTMLCanvasElement;
  file: File;
  onClose: () => void;
}

function save(file: File): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function StoryDialog({ sheet, file, onClose }: StoryDialogProps) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

  useEffect(() => {
    sheet.setAttribute("role", "img");
    sheet.setAttribute("aria-label", t("pase.imagen"));
    dialog.current?.prepend(sheet);
    dialog.current?.showModal();
    // El dibujo se puede volver a abrir: no se arma de nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  // Si cierra el menú sin mandar nada no es un error, y la imagen sigue ahí.
  const send = () => void navigator.share({ files: [file] }).catch(() => undefined);
  return (
    <dialog ref={dialog} className="story" onClose={onClose}>
      <div className="story-actions">
        <button type="button" className="boton boton-primario" onClick={canShare ? send : () => save(file)}>
          {t(canShare ? "pase.compartir" : "pase.guardarImagen")}
        </button>
        <button type="button" className="story-close" aria-label={t("pase.cerrar")} onClick={() => dialog.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
    </dialog>
  );
}
