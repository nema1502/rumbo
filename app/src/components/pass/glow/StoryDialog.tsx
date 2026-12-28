"use client";
// La historia, a la vista antes de que salga: se comparte con el menú del celular o, donde no lo hay, se guarda. Primero está la
// imagen, y cuando el video quedó listo ocupa su lugar: empieza igual. Lo que se ve es lo que se manda.
import { useCallback, useEffect, useRef } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";

interface StoryDialogProps {
  sheet: HTMLCanvasElement;
  file: File;
  /** Null mientras se hace, y también si este celular no puede. */
  film: File | null;
  /** Este celular no pudo ni abrir su propio video: que se mande la imagen. */
  onBroken: () => void;
  onClose: () => void;
}

function save(file: File): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function StoryDialog({ sheet, file, film, onBroken, onClose }: StoryDialogProps) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const sent = film ?? file;
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [sent] });

  useEffect(() => {
    sheet.setAttribute("role", "img");
    sheet.setAttribute("aria-label", t("pase.imagen"));
    picture.current?.prepend(sheet);
    dialog.current?.showModal();
    // El dibujo se puede volver a abrir: no se arma de nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  const play = useCallback(
    (video: HTMLVideoElement | null) => {
      if (!video || !film) return;
      const url = URL.createObjectURL(film);
      video.src = url;
      return () => {
        // Si se cierra cuando recién se está abriendo, primero deja de leer: si no, el navegador lo anota como un archivo que falta.
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
      };
    },
    [film],
  );

  // Si cierra el menú sin mandar nada no es un error, y la historia sigue ahí.
  const send = () => void navigator.share({ files: [sent] }).catch(() => undefined);
  return (
    <dialog ref={dialog} className="story" onClose={onClose}>
      <div ref={picture} className="story-picture">
        {film && <video ref={play} autoPlay loop muted playsInline aria-hidden="true" onError={onBroken} />}
      </div>
      <div className="story-actions">
        <button type="button" className="boton boton-primario" onClick={canShare ? send : () => save(sent)}>
          {t(canShare ? "pase.compartir" : "pase.guardar")}
        </button>
        <button type="button" className="story-close" aria-label={t("pase.cerrar")} onClick={() => dialog.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
    </dialog>
  );
}
