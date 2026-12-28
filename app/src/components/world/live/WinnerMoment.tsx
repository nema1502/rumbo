"use client";
// Salió el sorteo: la sala entera mira el número. Quien usa un lector de pantalla lo escucha en la cinta (tape.ts).
import { useT } from "@/i18n/client.tsx";

export function WinnerMoment({ pass }: { pass: number }) {
  const t = useT();
  return (
    <div className="live-winner" aria-hidden="true">
      <p>
        {t("mundo.vivo.credencial")} <strong>{pass}</strong>
      </p>
    </div>
  );
}
