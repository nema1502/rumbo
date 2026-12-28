// El frasco donde espera la plata de quien auspicia: es el contrato, dibujado. Atrás va el vidrio, en el medio las monedas y adelante el
// brillo. En el cuello, la brújula es la cerradura: gira cuando su celular la abre, y con nadie más. Sin hooks.
import type { ReactNode, Ref } from "react";

const GLASS = "M46 36V52C46 66 20 72 20 98V200C20 218 34 228 52 228H148C166 228 180 218 180 200V98C180 72 154 66 154 52V36Z";
const SHADE = "M140 36H154V52C154 66 180 72 180 98V200C180 218 166 228 148 228H122C146 224 156 212 156 194V104C156 82 140 74 140 56Z";

interface JarProps {
  children: ReactNode;
  /** Lo que lee el lector de pantalla: cuántas quedan. */
  label: string;
  /** Cuántas veces se abrió: con cada una, la cerradura gira. */
  turns: number;
  jar?: Ref<HTMLDivElement>;
}

export function Jar({ children, label, turns, jar }: JarProps) {
  return (
    <div ref={jar} className="game-jar" role="img" aria-label={label}>
      <svg className="jar-back" viewBox="0 0 200 240" aria-hidden="true">
        <ellipse className="jar-shadow" cx="100" cy="230" rx="92" ry="10" />
        <path className="jar-glass" d={GLASS} />
        <path className="jar-side" d={SHADE} />
      </svg>
      {children}
      <svg className="jar-front" viewBox="0 0 200 240" aria-hidden="true">
        <path className="jar-line" d={GLASS} />
        <rect className="jar-lip" x="34" y="18" width="132" height="22" rx="11" />
        <path className="jar-shine" d="M38 108V182M38 200V202M52 26H82" />
        <g className="jar-lock" transform="translate(100 60)">
          <circle className="jar-lock-face" r="21" />
          <circle className="jar-lock-ring" r="21" />
          <g transform="rotate(35)">
            <g key={turns} className="jar-lock-needle" data-turned={turns > 0 || undefined}>
              <path className="jar-lock-north" d="M0-16 6 0H-6Z" />
              <path className="jar-lock-south" d="M0 16-6 0H6Z" />
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}
