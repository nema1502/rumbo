"use client";
// "Tu isla": el botón que la viste. Muestra la bandera como está ahora.
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import type { WorldLook } from "@/world/types.ts";
import { openerId } from "./state.ts";

interface LookButtonProps {
  look: WorldLook;
  isOpen: boolean;
  onOpen(): void;
}

export function LookButton({ look, isOpen, onOpen }: LookButtonProps) {
  const t = useT();
  return (
    <button type="button" id={openerId("look")} className="build-look" aria-expanded={isOpen} onClick={onOpen}>
      <LookFlag look={look} />
      <span>{t("mundo.armar.tuIsla")}</span>
      <Icon name="palette" />
    </button>
  );
}

/** La bandera del evento, chica: su dibujo o su logo, en su color. "flat" trae los colores de la isla (world.css). */
export function LookFlag({ look }: { look: WorldLook }) {
  return (
    <span className="build-flag flat" data-accent={look.accent} data-logo={look.logoUrl !== null || undefined}>
      {look.logoUrl ? <img src={look.logoUrl} alt="" /> : <Icon name={look.emblem} />}
    </span>
  );
}
