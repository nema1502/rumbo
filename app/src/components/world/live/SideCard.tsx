"use client";
// Una ficha de la esquina: la plata o los votos. En la pared está abierta. En un celular es un botón con su número, para que la
// isla tenga lugar, y se abre al tocarlo.
import { useId, type ReactNode } from "react";
import { Icon, type IconName } from "@/world/icons.tsx";

interface SideCardProps {
  className: string;
  icon: IconName;
  /** Qué es, para quien no lo ve. */
  title: string;
  /** Lo que se lee en el celular con la ficha cerrada. */
  brief: string;
  isOpen: boolean;
  onToggle(): void;
  children: ReactNode;
}

export function SideCard({ className, icon, title, brief, isOpen, onToggle, children }: SideCardProps) {
  const id = useId();
  return (
    <section className={`live-card ${className}`} aria-label={title} data-open={isOpen || undefined} data-panel>
      <button type="button" className="live-fold" aria-label={`${title}: ${brief}`} aria-expanded={isOpen} aria-controls={id} onClick={onToggle}>
        <Icon name={icon} />
        <b data-dato>{brief}</b>
      </button>
      <div className="live-unfolded" id={id}>
        {children}
      </div>
    </section>
  );
}
