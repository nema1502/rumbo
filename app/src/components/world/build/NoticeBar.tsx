"use client";
// Lo último que pasó, dicho en una línea. El lector de pantalla se entera de todo; en la pantalla aparece solo lo que no se
// ve en la isla: por qué dos lugares van bien juntos, lo que falta, o que algo se puede deshacer.
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import type { T } from "@/i18n/index.ts";
import type { TemplateId } from "@/lib/plantillas.ts";
import { Icon } from "@/world/icons.tsx";
import { placeText } from "@/world/place-text.ts";
import { lowerFirst } from "./place-text.ts";
import { DICE_ID, openerId, type BuildAction, type Notice } from "./state.ts";
import { focusOn } from "./useFocusCare.ts";

/** Lo que se tarda en leer una línea con calma y llegar al botón. */
const SHOWN_MS = 7000;

function noticeText(t: T, template: TemplateId, notice: Notice): string {
  switch (notice.kind) {
    case "placed":
      if (notice.pair) return t(`mundo.armar.aviso.${notice.pair}`);
      return t("mundo.armar.aviso.placed", { lugar: placeText(t, template, notice.place, "nombre") });
    case "removed":
      return t("mundo.armar.aviso.removed", { lugar: lowerFirst(placeText(t, template, notice.place, "nombre")) });
    case "needsOne":
      return t(`mundo.armar.aviso.needsOne.${notice.place}`);
    case "missing":
      return t(`mundo.armar.aviso.missing.${notice.field}`);
    case "message":
      return notice.text;
    default:
      return t(`mundo.armar.aviso.${notice.kind}`);
  }
}

/** Que un lugar cayó en la isla ya se ve: eso se dice en voz alta y nada más. */
const isSeen = (notice: Notice): boolean => notice.kind === "placed" && notice.pair === null;

interface NoticeBarProps {
  notice: Notice | null;
  template: TemplateId;
  dispatch(action: BuildAction): void;
}

export function NoticeBar({ notice, template, dispatch }: NoticeBarProps) {
  const t = useT();
  const bar = useRef<HTMLDivElement>(null);
  /** Lo último que se mostró: el cartel se va con su texto puesto. */
  const [shown, setShown] = useState<Notice | null>(null);
  if (notice && !isSeen(notice) && notice !== shown) setShown(notice);
  useEffect(() => {
    if (!notice) return;
    const timer = setInterval(() => {
      // Mientras alguien está por tocar "Deshacer", espera.
      if (!bar.current?.matches(":hover, :focus-within")) dispatch({ type: "dismissNotice" });
    }, SHOWN_MS);
    return () => clearInterval(timer);
  }, [notice, dispatch]);
  return (
    <>
      {/* Lo que se escucha está siempre en la página: un aviso adentro de algo escondido no se lee nunca. */}
      <p className="oculto-visual" role="status">
        {notice && noticeText(t, template, notice)}
      </p>
      <div className="build-notice" ref={bar} data-shown={(shown !== null && shown === notice) || undefined}>
        {/* Que salió otra isla se ve en toda la pantalla: ahí va solo cómo volver. */}
        {shown?.kind !== "rolled" && <p aria-hidden="true">{shown && noticeText(t, template, shown)}</p>}
        {shown && "undo" in shown && shown.undo && (
          <button
            type="button"
            onClick={() => {
              dispatch({ type: "undo" });
              // Este botón se va con su aviso: el foco pasa a lo que volvió a como estaba.
              focusOn(shown.kind === "removed" ? openerId(shown.place) : DICE_ID);
            }}
          >
            {shown.kind !== "restored" && <Icon name="undo" />}
            {t(shown.kind === "restored" ? "mundo.armar.deCero" : "mundo.armar.deshacer")}
          </button>
        )}
      </div>
    </>
  );
}
