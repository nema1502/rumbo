"use client";
// Antes de votar en un evento de verdad: anotarse en la lista, desde el celular con el que se va a votar. Las opciones se ven, y
// todavía no se tocan.
import { Why } from "@/components/scene/Why.tsx";
import { useT } from "@/i18n/client.tsx";

interface VoteJoinProps {
  options: readonly { label: string }[];
  /** La página se abrió adentro de otra aplicación: lo que se guarde ahí no lo ve el navegador de siempre. */
  isInsideApp: boolean;
}

export function VoteJoin({ options, isInsideApp }: VoteJoinProps) {
  const t = useT();
  return (
    <>
      <ul className="vote-names">
        {options.map(({ label }, i) => (
          <li key={i} data-dato>
            {label}
          </li>
        ))}
      </ul>
      {isInsideApp ? (
        <div className="vote-problem" role="alert">
          {t("voto.tarjeta.enElNavegador")}
          <Why title={t("voto.tarjeta.enElNavegador")}>{t("voto.tarjeta.adentroDeOtra")}</Why>
        </div>
      ) : (
        <p className="vote-line">{t("voto.tarjeta.primero")}</p>
      )}
    </>
  );
}
