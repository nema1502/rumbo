"use client";
// Levanta el QR, o lo vuelve a bajar para que sea el puente. Es siempre el mismo botón, arriba a la derecha: con el QR abajo está sobre
// la brújula en chico, con sus luces; con el QR arriba, al lado del menú.
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import { QrIcon } from "./QrIcon.tsx";

interface FlipButtonProps {
  isUp: boolean;
  /** Mientras la persona cruza el puente, todavía no se puede levantar. */
  isReady: boolean;
  onFlip: () => void;
}

export function FlipButton({ isUp, isReady, onFlip }: FlipButtonProps) {
  const t = useT();
  return (
    <button type="button" className="pass-flip" onClick={onFlip} disabled={!isReady} aria-label={t(isUp ? "pase.verIsla" : "pase.verQr")}>
      {isUp ? <Icon name="island" /> : <QrIcon />}
    </button>
  );
}
