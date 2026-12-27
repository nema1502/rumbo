"use client";
// Lo que dice una credencial de papel: cuándo y dónde es, qué entrada es y qué le toca a la persona, con lo que ya retiró.
import { BeneficiosCredencial, useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { Fold } from "./Fold.tsx";

interface PassDetailsProps {
  /** Cuándo y dónde, en una frase. */
  when: string;
  ticket: string;
  /** El número que le dio el registro del evento, si ya lo confirmó. */
  number: number | null;
  total: number;
  team?: string | null;
  diet?: string | null;
}

export function PassDetails({ when, ticket, number, total, team, diet }: PassDetailsProps) {
  const t = useT();
  const lang = useLang();
  const { visit } = useEstadoCredencial();
  return (
    <Fold icon="pass" title={t("evento.credencial.beneficios")} note={ticket}>
      <BeneficiosCredencial />
      <p>{when}</p>
      <p>{number !== null ? t("evento.credencial.numero", { n: number, total }) : t("evento.credencial.sinNumero")}</p>
      {team && <p>{t("kit.credencial.equipo", { nombre: team })}</p>}
      {diet && <p>{t("kit.credencial.dieta", { texto: diet })}</p>}
      {visit && (
        <p>
          {t("pozo.visita", { monto: formatAmount(lang, visit.perPerson), maximo: visit.maxPeople })}{" "}
          <a className="enlace" href={visit.path}>
            {t("pozo.visitaVer")}
          </a>
        </p>
      )}
    </Fold>
  );
}
