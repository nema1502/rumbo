"use client";
// Un celular de la puerta pide contar para este auspicio: sus seis letras, grandes, para compararlas con las que muestra él, y un toque.
// Si quien auspicia atiende la puerta con este mismo celular, no hay nada que comparar.
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { useSettled } from "../useSettled.ts";
import "./seat.css";

/** Si quien organiza descarta justo el celular que se está comparando, acá aparece otro: el toque que iba para el primero no autoriza al segundo. */
const RESTS_MS = 1000;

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
  /** Apareció en lugar de otro que se estaba comparando: hay que volver a mirar las letras. */
  isSwapped: boolean;
  isChanging: boolean;
  onCount: () => void;
  onNotThat: () => void;
}

export function DoorPhoneAsk({ letters, isOwn, isSwapped, isChanging, onCount, onNotThat }: DoorPhoneAskProps) {
  const t = useT();
  const isSettled = useSettled(letters, RESTS_MS);
  return (
    <section className="door-ask">
      <p>{t(isOwn ? "auspicia.puerta.propio" : isSwapped ? "auspicia.puerta.cambio" : "auspicia.puerta.pregunta")}</p>
      <Letters>{letters}</Letters>
      <Boton onClick={() => isSettled && onCount()} aria-busy={isChanging || undefined} aria-disabled={!isSettled} data-rests={!isSettled || undefined}>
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
