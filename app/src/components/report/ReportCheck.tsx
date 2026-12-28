// "Comprobalo vos", en el informe: cómo contar en el registro público a quienes entraron y lo que se entregó, sin pasar por Rumbo, y
// qué prueba y qué no. En Solana las credenciales son otra cosa, y queda la explicación general. Sin hooks.
import { Coded, OutLink, Proofs } from "@/components/sponsor/check-parts.tsx";
import type { T } from "@/i18n/index.ts";
import { chainIsSolana } from "@/lib/cadena.ts";
import type { ReportContract } from "@/server/informe/auspicio.ts";

interface ReportCheckProps {
  t: T;
  contracts: readonly ReportContract[];
  /** A la gente de este evento la hizo un programa. */
  isMadeUp?: boolean;
  /** La plata la puso quien auspicia desde su celular: a su gente la contaron los que autorizó esa persona, y no quien organiza. */
  isSponsorCounting?: boolean;
}

export function ReportCheck({ t, contracts, isMadeUp = false, isSponsorCounting = false }: ReportCheckProps) {
  const isSolana = chainIsSolana();
  const isNumbered = contracts.some(({ benefits }) => benefits.length > 0);
  return (
    <div className="report-check">
      <h2 id="comprobar">{t("pozo.comprobalo")}</h2>
      <Proofs title={t("pozo.prueba.titulo")} items={[t("informe.prueba.unaVez"), ...(isSponsorCounting ? [t("informe.prueba.auspicio")] : []), t("pozo.prueba.nombres")]} areTrue />
      <Proofs title={t("pozo.noPrueba.titulo")} items={[...(isMadeUp ? [t("pozo.cuenta.scripted")] : []), t("informe.noPrueba.puerta"), t("pozo.noPrueba.celulares")]} />
      <section className="report-wide">
        <h3>{t("pozo.contar.titulo")}</h3>
        <Coded>{t(isSolana ? "comprobar.evento" : "informe.comprobar.texto")}</Coded>
        {isNumbered && <Coded>{t("informe.comprobar.canjes")}</Coded>}
        {contracts.map(({ url, tickets, benefits }) => (
          <div key={url} className="report-contract">
            <OutLink href={isSolana ? url : `${url}?filter=events`} isBig={contracts.length === 1}>
              {contracts.length === 1 ? t("informe.comprobar.ver") : t("informe.comprobar.verDe", { entrada: tickets })}
            </OutLink>
            {benefits.length > 0 && <p>{benefits.map(({ index, name }) => t("comprobar.canje", { n: index, nombre: name })).join(", ")}</p>}
          </div>
        ))}
      </section>
    </div>
  );
}
