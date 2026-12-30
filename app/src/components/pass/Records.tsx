"use client";
// Lo que quedó de esta persona en el registro público: su inscripción, su entrada, cada cosa que retiró y, si hay quien pague por
// persona, su visita contada y la página que lee el pago de la red. Las que siguen a la inscripción aparecen solas, cuando la red las confirma.
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useT } from "@/i18n/client.tsx";

export function Records({ registration }: { registration: string }) {
  const t = useT();
  const { checkedIn, arrival, benefits, visit } = useEstadoCredencial();
  const records = [
    { id: "registration", name: t("comprobar.inscripcion"), url: registration },
    { id: "entry", name: t("comprobar.entrada"), url: checkedIn && arrival?.txUrl },
    ...benefits.map(({ id, name, redeemed, txUrl }) => ({ id, name, url: redeemed && txUrl })),
    { id: "counted", name: t("comprobar.contada"), url: visit?.txUrl },
    { id: "paid", name: t("comprobar.pago"), url: visit?.path },
  ];
  return (
    <ul className="records">
      {records.map(
        ({ id, name, url }) =>
          url && (
            <li key={id}>
              <a className="enlace" href={url} target="_blank" rel="noopener noreferrer">
                {name}
              </a>
            </li>
          ),
      )}
    </ul>
  );
}
