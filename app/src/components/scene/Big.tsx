"use client";
// El número gigante. Uno por pantalla. Cuando cambia, cada cifra que cambió sube y deja entrar a la que sigue; las demás ni se mueven.
import { useState, type CSSProperties, type ReactNode } from "react";
import { useLang } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/format.ts";
import "./big.css";

interface BigProps {
  value: number;
  /** Lo que va arriba del número: "Ya hay", "Con vos somos". */
  lead?: ReactNode;
  /** Lo que va al lado, al pie: "personas contadas". */
  label?: string;
  className?: string;
}

export function Big({ value, lead, label, className = "" }: BigProps) {
  const lang = useLang();
  const shown = formatAmount(lang, value);
  const [{ from, to }, setPair] = useState({ from: shown, to: shown });
  // El que se veía queda como el de antes: así se sabe qué cifras tienen que rodar.
  if (to !== shown) setPair({ from: to, to: shown });
  const before = from.padStart(to.length, " ");
  return (
    <p className={`big ${className}`} style={{ "--big-digits": Math.max(2, to.length) } as CSSProperties}>
      {lead && <span className="big-lead">{lead}</span>}
      <span className="big-line">
        <b className="big-number" data-dato>
          <span className="oculto-visual">{to}</span>
          <span aria-hidden="true" data-shown={to}>
            {[...to].map((digit, i) => {
              const old = before[before.length - to.length + i]!;
              const isNew = old !== digit;
              return (
                // Se cuentan desde la derecha: al pasar de 9 a 10, el 9 rueda en su lugar y el 1 entra al lado.
                <span key={to.length - i} className="big-digit">
                  {isNew && <i key={`old ${from}`} className="big-old">{old}</i>}
                  <i key={isNew ? to : digit} className={isNew ? "big-new" : undefined}>{digit}</i>
                </span>
              );
            })}
          </span>
        </b>
        {label && <span className="big-label">{label}</span>}
      </span>
    </p>
  );
}
