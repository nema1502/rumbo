"use client";
// Una ficha abierta: en la computadora va al costado de la isla, y en el celular sube desde abajo.
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon, type IconName } from "@/world/icons.tsx";

interface CardProps {
  icon: IconName;
  title: string;
  onClose(): void;
  /** Abajo, del otro lado de "Listo": sacar el lugar de la isla. */
  aside?: ReactNode;
  children: ReactNode;
}

export function Card({ icon, title, onClose, aside, children }: CardProps) {
  const t = useT();
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  // Al abrirse recibe el foco: con el teclado se sigue desde ahí, y el lector de pantalla dice qué ficha es.
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  return (
    <section className="build-card" ref={panel} tabIndex={-1} aria-labelledby={titleId}>
      <header className="build-card-head">
        <Icon name={icon} />
        <h2 id={titleId}>{title}</h2>
      </header>
      <div className="build-card-body">{children}</div>
      <footer className="build-card-foot">
        {aside}
        <button type="button" className="build-soft" onClick={onClose}>
          {t("mundo.armar.listo")}
        </button>
      </footer>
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
