"use client";
// Lo que quedó de esta persona en el registro público: su inscripción, su entrada y cada cosa que retiró. Las que siguen a la
// inscripción aparecen solas, cuando la red las confirma.
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useT } from "@/i18n/client.tsx";

export function Records({ registration }: { registration: string }) {
  const t = useT();
  const { checkedIn, arrival, benefits } = useEstadoCredencial();
  const records = [
    { id: "registration", name: t("comprobar.inscripcion"), url: registration },
    { id: "entry", name: t("comprobar.entrada"), url: checkedIn && arrival?.txUrl },
    ...benefits.map(({ id, name, redeemed, txUrl }) => ({ id, name, url: redeemed && txUrl })),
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
