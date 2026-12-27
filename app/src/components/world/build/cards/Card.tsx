"use client";
// Una ficha abierta: en la computadora va al costado de la isla, y en el celular sube desde abajo. Tiene lo que hay que elegir y
// nada más; cómo funciona ese lugar está atrás del signo de pregunta.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon, type IconName } from "@/world/icons.tsx";

interface CardProps {
  icon: IconName;
  title: string;
  onClose(): void;
  /** Cómo funciona, para quien lo pregunte. */
  help?: string;
  /** Lo que se puede hacer con el lugar entero, al lado de la cruz: sacarlo de la isla. */
  aside?: ReactNode;
  children?: ReactNode;
}

export function Card({ icon, title, onClose, help, aside, children }: CardProps) {
  const t = useT();
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const [isHelpOpen, setHelpOpen] = useState(false);
  // Al abrirse recibe el foco: con el teclado se sigue desde ahí, y el lector de pantalla dice qué ficha es.
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  return (
    <section className="build-card" ref={panel} tabIndex={-1} aria-labelledby={`${id}title`}>
      <header className="build-card-head">
        <Icon name={icon} />
        <h2 id={`${id}title`}>{title}</h2>
        {help && (
          <button
            type="button"
            className="build-why"
            aria-label={t("mundo.armar.como")}
            aria-expanded={isHelpOpen}
            aria-controls={`${id}help`}
            onClick={() => setHelpOpen(!isHelpOpen)}
          >
            ?
          </button>
        )}
        {aside}
        <button type="button" className="build-close" aria-label={t("mundo.armar.cerrar")} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="build-card-body">
        {help && (
          <p className="build-help" id={`${id}help`} hidden={!isHelpOpen}>
            {help}
          </p>
        )}
        {children}
      </div>
    </section>
  );
}

/** Algo que conviene saber, con su dibujo. */
export function Tip({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <p className="build-tip">
      <Icon name={icon} />
      <span>{children}</span>
    </p>
  );
}
