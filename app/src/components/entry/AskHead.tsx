"use client";
// Lo de arriba de cada pregunta: volver, y la pregunta. Desde la primera se vuelve al evento; desde las demás, a la anterior.
import Link from "next/link";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import "./entry.css";

interface AskHeadProps {
  /** El campo que contesta. Si son fichas y no un campo, no hace falta: el grupo toma su nombre de acá (id="pregunta"). */
  field?: string;
  back: string | (() => void);
  children: string;
}

export function AskHead({ field, back, children }: AskHeadProps) {
  const t = useT();
  return (
    <div className="ask-head">
      {typeof back === "string" ? (
        <Link className="ask-back" href={back} aria-label={t("evento.form.volver")}>
          <Icon name="back" />
        </Link>
      ) : (
        <button type="button" className="ask-back" aria-label={t("accion.volver")} onClick={back}>
          <Icon name="back" />
        </button>
      )}
      <label id="pregunta" htmlFor={field}>
        {children}
      </label>
    </div>
  );
}
