"use client";
// Lo que se lee desde el fondo de la sala: el evento, cuántas personas entraron y qué hora es ahí.
import type { ReactNode } from "react";
import { LogoRumbo } from "@/components/Marca.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";

interface EnteredCardProps {
  name: string;
  entered: number;
  registered: number;
  /** La hora del evento, ya escrita. */
  time: string;
  /** En vivo, sin señal, o el día repetido. */
  status: ReactNode;
}

export function EnteredCard({ name, entered, registered, time, status }: EnteredCardProps) {
  const t = useT();
  const lang = useLang();
  return (
    <section className="live-card live-entered">
      <h1>
        <LogoRumbo />
        <span>{name}</span>
      </h1>
      <p className="live-total">
        {/* Con una clave nueva, el número late cada vez que alguien entra. */}
        <strong key={entered}>{formatAmount(lang, entered)}</strong>{" "}
        <span>
          {t(entered === 1 ? "mundo.vivo.adentro1" : "mundo.vivo.adentro")}{" "}
          <small>{t("mundo.vivo.inscritas", { n: formatAmount(lang, registered) })}</small>
        </span>
      </p>
      <p className="live-now">
        <b>{time}</b> {status}
      </p>
    </section>
  );
}
