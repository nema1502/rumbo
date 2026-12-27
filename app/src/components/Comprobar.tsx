// "Cómo comprobarlo": plegado, los enlaces a lo que quedó escrito en la red, en un explorador que no es de Rumbo. Lo
// llevan el informe, la verificación del panel y la credencial: es lo que permite no creerle a Rumbo. Sin estado.
import type { T } from "@/i18n/index.ts";
import type { ContractBenefit } from "@/server/panel.ts";

interface Props {
  t: T;
  texto: string;
  /** Con `canjes`, el enlace dice qué se entrega con cada número de redeem: sin eso, quien abre el contrato no puede contar los almuerzos. */
  enlaces: Array<{ url: string; etiqueta: string; canjes?: ContractBenefit[] }>;
  className?: string;
}

export function Comprobar({ t, texto, enlaces, className }: Props) {
  if (enlaces.length === 0) return null;
  return (
    <details className={className ? `comprobar ${className}` : "comprobar"}>
      <summary>{t("comprobar.titulo")}</summary>
      <p>{texto}</p>
      <ul>
        {enlaces.map(({ url, etiqueta, canjes }) => (
          <li key={url}>
            <a className="enlace" href={url} target="_blank" rel="noopener noreferrer">
              {etiqueta}
            </a>
            {canjes && canjes.length > 0 && <p>{t("comprobar.canjes", { lista: canjes.map((c) => t("comprobar.canje", { n: c.index, nombre: c.name })).join(", ") })}</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}
