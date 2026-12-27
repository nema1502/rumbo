"use client";
// Lo que oye un lector de pantalla cuando pasa algo en la escena: que la persona entró, y que el auspicio pagó porque vino. Lo demás
// lo cuenta el camino de la hoja (world/path/PassPath.tsx). Al volver a abrir la credencial no se dice nada: ya no es noticia.
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";

interface PassNewsProps {
  hasArrived: boolean;
  /** Cuántas personas son con ella, si se sabe. */
  place: number | null;
  isPaid: boolean;
}

export function PassNews({ hasArrived, place, isPaid }: PassNewsProps) {
  const t = useT();
  const lang = useLang();
  const { visit } = useEstadoCredencial();
  return (
    <>
      <p className="oculto-visual" role="status">
        {hasArrived && (place === null ? t("pase.aviso.adentro") : t("pase.aviso.entraste", { n: place }))}
      </p>
      <p className="oculto-visual" role="status">
        {isPaid && visit && t("pozo.visita", { monto: formatAmount(lang, visit.perPerson), maximo: visit.maxPeople })}
      </p>
    </>
  );
}
