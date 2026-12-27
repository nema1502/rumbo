"use client";
// Los botones del final: publicar, que es a lo que se vino, y al costado lo demás.
import type { ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import { openerId } from "./state.ts";

interface ActionBarProps {
  isMoreOpen: boolean;
  isSaving: boolean;
  onMore(): void;
  onPublish(): void;
  /** La credencial, que en el celular va acá. */
  children: ReactNode;
}

export function ActionBar({ isMoreOpen, isSaving, onMore, onPublish, children }: ActionBarProps) {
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
        <Icon name="dots" strokeWidth="3.4" />
      </button>
      {children}
      <button type="button" className="build-go" aria-disabled={isSaving} onClick={onPublish}>
        {t(isSaving ? "mundo.armar.unMomento" : "mundo.armar.publicar")}
      </button>
    </div>
  );
}
