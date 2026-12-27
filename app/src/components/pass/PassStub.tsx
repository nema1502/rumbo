"use client";
// El talón: lo que dice una credencial de papel. Cuándo y dónde es, qué entrada es, y lo que la organización anotó de la persona.
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useT } from "@/i18n/client.tsx";
import { RecordLink } from "./RecordLink.tsx";

interface PassStubProps {
  /** Cuándo y dónde, en una frase. */
  when: string;
  ticket: string;
  /** El número que le dio el registro del evento, si ya lo confirmó. */
  number: number | null;
  total: number;
  team?: string | null;
  diet?: string | null;
}

export function PassStub({ when, ticket, number, total, team, diet }: PassStubProps) {
  const t = useT();
  const { checkedIn, arrival } = useEstadoCredencial();
  const entry = t("evento.credencial.entrada");
  return (
    <div className="stub" data-dato>
      <strong>{when}</strong>
      <span>{number === null ? ticket : `${ticket}. ${t("evento.credencial.numero", { n: number, total })}`}</span>
      {checkedIn && arrival?.txUrl && <span>{entry}: <RecordLink url={arrival.txUrl} label={entry} /></span>}
      {team && <span>{t("kit.credencial.equipo", { nombre: team })}</span>}
      {diet && <span>{t("kit.credencial.dieta", { texto: diet })}</span>}
    </div>
  );
}
