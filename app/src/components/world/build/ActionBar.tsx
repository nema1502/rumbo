"use client";
// Los botones del final: publicar, que es a lo que se vino, y a los costados lo demás.
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import { openerId } from "./state.ts";

interface ActionBarProps {
  isMoreOpen: boolean;
  isSaving: boolean;
  onMore(): void;
  onSeePass(): void;
  onPublish(): void;
}

export function ActionBar({ isMoreOpen, isSaving, onMore, onSeePass, onPublish }: ActionBarProps) {
  const t = useT();
  return (
    <div className="build-actions">
      <button
        type="button"
        id={openerId("more")}
        className="build-round"
        aria-label={t("mundo.armar.opciones")}
        title={t("mundo.armar.opciones")}
        aria-expanded={isMoreOpen}
        onClick={onMore}
      >
        <Icon name="list" />
      </button>
      {/* En la computadora la credencial está siempre a la vista: este botón es del celular. */}
      <button type="button" className="build-round build-see-pass" aria-label={t("mundo.armar.pase.ver")} onClick={onSeePass}>
        <Icon name="pass" />
      </button>
      <button type="button" className="build-go" aria-disabled={isSaving} onClick={onPublish}>
        {t(isSaving ? "mundo.armar.unMomento" : "mundo.armar.publicar")}
      </button>
    </div>
  );
}
