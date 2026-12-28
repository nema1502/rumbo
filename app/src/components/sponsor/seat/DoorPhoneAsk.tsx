"use client";
// Un celular de la puerta pide contar para este auspicio: sus seis letras, grandes, para compararlas con las que muestra él, y un toque.
// Si quien auspicia atiende la puerta con este mismo celular, no hay nada que comparar.
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import "./seat.css";

/** Las letras, de a una: así se comparan. */
export const Letters = ({ children: letters }: { children: string }) => (
  <span className="door-letters" role="img" aria-label={[...letters].join(" ")} data-dato>
    {[...letters].map((letter, i) => (
      <b key={i} aria-hidden="true">
        {letter}
      </b>
    ))}
  </span>
);

interface DoorPhoneAskProps {
  letters: string;
  isOwn: boolean;
  isChanging: boolean;
  onCount: () => void;
  onNotThat: () => void;
}

export function DoorPhoneAsk({ letters, isOwn, isChanging, onCount, onNotThat }: DoorPhoneAskProps) {
  const t = useT();
  return (
    <section className="door-ask">
      <p>{t(isOwn ? "auspicia.puerta.propio" : "auspicia.puerta.pregunta")}</p>
      <Letters>{letters}</Letters>
      <Boton onClick={onCount} aria-busy={isChanging || undefined}>
        {t(isChanging ? "auspicia.puerta.contando" : "auspicia.puerta.contar")}
      </Boton>
      {!isOwn && (
        // Mientras se autoriza no se ve, y guarda su lugar: el botón que se acaba de tocar no se mueve.
        <button type="button" className="door-not" onClick={onNotThat} data-away={isChanging || undefined}>
          {t("auspicia.puerta.no")}
        </button>
      )}
    </section>
  );
}
