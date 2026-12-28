"use client";
// El "?" de la votación, en tres frases: que se cuenta sin tu nombre, cómo, y cuándo se podría adivinar. Lo demás está en la página
// pública. Lo único que tiene que estar acá es con qué comparar que todos los celulares votan en la misma.
import { Why } from "@/components/scene/Why.tsx";
import { useT } from "@/i18n/client.tsx";

interface VoteTrustProps {
  /** Lo que explica este momento en particular, antes que lo demás. */
  first: readonly string[];
  /** El evento de muestra: los dos pasos van juntos, y se dice. */
  isSample: boolean;
  contract: string | null;
  /** La página pública de esta votación, donde se comprueba. */
  href: string;
}

export function VoteTrust({ first, isSample, contract, href }: VoteTrustProps) {
  const t = useT();
  const always = ["voto.tarjeta.sinNombre", isSample ? "voto.tarjeta.deMuestra" : "voto.tarjeta.porque", "voto.tarjeta.pocos"];
  return (
    <Why title={t("voto.tarjeta.secreto")}>
      {[...first, ...always.map((key) => t(key))].map((text) => (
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
