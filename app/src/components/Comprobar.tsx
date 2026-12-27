// "Cómo comprobarlo": plegado, los enlaces a lo que quedó escrito en la red, en un explorador que no es de Rumbo. Lo
// llevan el informe, la verificación del panel y la credencial: es lo que permite no creerle a Rumbo. Sin estado.
import type { T } from "@/i18n/index.ts";

interface Props {
  t: T;
  texto: string;
  enlaces: Array<{ url: string; etiqueta: string }>;
  className?: string;
}

export function Comprobar({ t, texto, enlaces, className }: Props) {
  if (enlaces.length === 0) return null;
  return (
    <details className={className ? `comprobar ${className}` : "comprobar"}>
      <summary>{t("comprobar.titulo")}</summary>
      <p>{texto}</p>
      <ul>
        {enlaces.map(({ url, etiqueta }) => (
          <li key={url}>
            <a className="enlace" href={url} target="_blank" rel="noopener noreferrer">
              {etiqueta}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
