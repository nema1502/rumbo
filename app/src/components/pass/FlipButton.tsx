"use client";
// Levanta el QR, o lo vuelve a bajar para que sea el puente. Es siempre el mismo botón, en la misma esquina: con el QR abajo, ahí
// está la brújula en chico, con sus luces.
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";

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
      {isUp ? (
        <Icon name="island" />
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5M20 14v2.5M14 17.5V20M17.5 18v2H20" />
        </svg>
      )}
    </button>
  );
}
