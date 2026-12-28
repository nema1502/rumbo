"use client";
// Una ficha de la hoja que asoma debajo de la escena: un dibujo, dos palabras y, al tocarla, lo que hay adentro. Es un <details> del
// navegador. Un enlace a algo que está adentro (el camino lleva a los stands, al equipo) la abre.
import { useEffect, useRef, type ReactNode } from "react";
import { Icon, type IconName } from "@/world/icons.tsx";
import "./sheet.css";

interface FoldProps {
  icon: IconName;
  title: string;
  /** Para llegar a ella con un enlace (#ruta-titulo). */
  titleId?: string;
  /** Un dato corto al lado del título: "2 de 3", "Guardada". */
  note?: ReactNode;
  children: ReactNode;
}

export function Fold({ icon, title, titleId, note, children }: FoldProps) {
  const fold = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const openIfAsked = () => {
      const target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
      if (!target || !fold.current?.contains(target)) return;
      fold.current.open = true;
      target.scrollIntoView();
    };
    openIfAsked();
    window.addEventListener("hashchange", openIfAsked);
    return () => window.removeEventListener("hashchange", openIfAsked);
  }, []);

  return (
    <details ref={fold} className="fold">
      <summary className="toca">
        <span className="fold-icon">
          <Icon name={icon} />
        </span>
        <h2 id={titleId}>{title}</h2>
        {note && <span className="fold-note">{note}</span>}
      </summary>
      <div className="fold-inside">{children}</div>
    </details>
  );
}
