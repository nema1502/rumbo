"use client";
// Lo que se lee desde el fondo de la sala: cuánta gente entró. Al lado, en chico, de qué evento es y qué hora es ahí.
import type { ReactNode } from "react";
import { LogoRumbo } from "@/components/Marca.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";

interface EnteredCountProps {
  name: string;
  entered: number;
  registered: number;
  /** La hora del evento, ya escrita. */
  time: string;
  /** En vivo, o sin señal. */
  status: ReactNode;
}

export function EnteredCount({ name, entered, registered, time, status }: EnteredCountProps) {
  const t = useT();
  const lang = useLang();
  return (
    <section className="live-main" data-panel>
      <EventName name={name} />
      <p className="live-total">
        {/* Con una clave nueva, el número late cada vez que alguien entra. */}
        <strong key={entered}>{formatAmount(lang, entered)}</strong>{" "}
        <span>
          {t("mundo.vivo.adentro")} <OutOf registered={registered} />
        </span>
      </p>
      <p className="live-now">
        <b data-dato>{time}</b> {status}
      </p>
    </section>
  );
}

/** "de 200": de cuánta gente anotada. Sin nadie anotado no se dice: "0 adentro de 0" parece un error. */
export function OutOf({ registered }: { registered: number }) {
  const t = useT();
  const lang = useLang();
  return registered > 0 && <small>{t("mundo.vivo.de", { n: formatAmount(lang, registered) })}</small>;
}

export function EventName({ name }: { name: string }) {
  return (
    <h1>
      <LogoRumbo />
      <span data-dato>{name}</span>
    </h1>
  );
}
