"use client";
// La historia, a la vista antes de que salga: se comparte con el menú del celular o, donde no lo hay, se guarda. Primero está la
// imagen, y cuando el video quedó listo ocupa su lugar: empieza igual. Lo que se ve es lo que se manda, y nunca hace falta esperar al
// video: el botón manda lo que haya. Es un toque nuevo, que es lo que un iPhone pide para compartir.
import { useCallback, useEffect, useRef } from "react";
import { useT } from "@/i18n/client.tsx";
import { openDialog } from "@/lib/open-dialog.ts";
import { Icon } from "@/world/icons.tsx";
import type { StoryInHand } from "./useStory.ts";

function save(file: File): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function StoryDialog({ story, hasFailed, film, isFilming, meter, open, dropFilm, close }: StoryInHand) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const sheet = story?.sheet;
  const sent = film ?? story?.file;
  const canShare = sent !== undefined && typeof navigator.canShare === "function" && navigator.canShare({ files: [sent] });

  useEffect(() => openDialog(dialog.current), []);
  useEffect(() => {
    if (!sheet) return;
    sheet.setAttribute("role", "img");
    sheet.setAttribute("aria-label", t("pase.imagen"));
    picture.current?.prepend(sheet);
    return () => sheet.remove();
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

  const send = () => {
    if (!sent) return;
    if (!canShare) return save(sent);
    // Si cierra el menú sin mandar nada no es un error, y la historia sigue ahí.
    void navigator.share({ files: [sent] }).catch(() => undefined);
  };
  const action = hasFailed ? "accion.reintentar" : !sent ? "pase.espera" : canShare ? "pase.compartir" : "pase.guardar";
  return (
    <dialog ref={dialog} className="story" onClose={close}>
      <div ref={picture} className="story-picture" aria-busy={!story && !hasFailed}>
        {hasFailed && <p role="alert">{t("pase.imagen.error")}</p>}
        {film && <video ref={play} autoPlay loop muted playsInline aria-hidden="true" onError={dropFilm} />}
        {isFilming && (
          // Se llena mientras se hace el video. Va vacío: con un triángulo adentro parecía un botón, y no hay nada que tocar. El número no se
          // dice, porque cambiaría treinta veces por segundo
          <svg ref={meter} className="story-meter" viewBox="0 0 44 44" role="img" aria-label={t("pase.video")}>
            <circle cx="22" cy="22" r="17" />
            <circle cx="22" cy="22" r="17" pathLength="1" />
          </svg>
        )}
      </div>
      <div className="story-actions">
        <button type="button" className="boton boton-primario" aria-disabled={!sent && !hasFailed} onClick={hasFailed ? open : send}>
          {t(action)}
        </button>
        <button type="button" className="story-close" aria-label={t("pase.cerrar")} onClick={() => dialog.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
    </dialog>
  );
}
