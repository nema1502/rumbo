"use client";
// El "?" de la votación: lo que hay que saber para confiar en ella, entero. Por qué son dos pasos, cuándo se podría adivinar un voto,
// y con qué comparar que todas las personas están votando en la misma.
import { Why } from "@/components/aura/Why.tsx";
import { useT } from "@/i18n/client.tsx";

interface VoteTrustProps {
  /** Lo que explica este momento en particular, antes que lo demás. */
  first: readonly string[];
  contract: string | null;
  /** La página pública de esta votación, donde se comprueba. */
  href: string;
}

const ALWAYS = ["voto.tarjeta.porque", "voto.tarjeta.celular", "voto.tarjeta.listoTexto", "voto.publica.limites.gente", "voto.tarjeta.unaVez"];

export function VoteTrust({ first, contract, href }: VoteTrustProps) {
  const t = useT();
  return (
    <Why title={t("voto.tarjeta.secreto")}>
      {[...first, ...ALWAYS.map((key) => t(key))].map((text) => (
        <p key={text}>{text}</p>
      ))}
      {contract && (
        <details className="voto-misma">
          <summary>{t("voto.tarjeta.misma")}</summary>
          <p>{t("voto.tarjeta.mismaTexto")}</p>
          <code>{contract}</code>
        </details>
      )}
      <a className="enlace" href={href} target="_blank" rel="noopener">
        {t("voto.publica.como")}
      </a>
    </Why>
  );
}
