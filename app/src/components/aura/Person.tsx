// Una persona de cuerpo entero. La misma semilla (su nombre) da siempre la misma persona, en todas las pantallas (person/look.ts).
// No usa hooks: se arma igual en el servidor y en el navegador.
import type { CSSProperties } from "react";
import { Figure, Outline, PAPER } from "./person/Figure.tsx";
import { lookOf } from "./person/look.ts";
import "./person/person.css";

interface PersonProps {
  seed: string;
  code?: string | null;
  /** Parada, caminando en su lugar, o saludando. */
  pose?: "stand" | "walk" | "wave";
  /** Cuántas bandas de su aura están prendidas, de 0 a 4. Salen de lo que hizo: nunca de adorno. */
  glow?: 0 | 1 | 2 | 3 | 4;
  /** El aura entera, como un resplandor: un filo claro y después una luz que se apaga de a poco. Sobre lo negro, las bandas la harían una
      calcomanía. */
  soft?: boolean;
  /** De madera, sin pintar: un lugar libre. */
  bare?: boolean;
  /** Lo que lee el lector de pantalla. Sin esto es un dibujo al lado de su nombre. */
  label?: string;
  className?: string;
}

/** Cuánto sale cada banda del aura, de adentro hacia afuera. */
const REACH = [8, 20, 34, 50] as const;
/** Lo mismo como un resplandor: cuánto sale cada paso y qué tan lleno va. El primero es el filo. */
const SOFT = [[5, 1], [14, 0.34], [22, 0.2], [30, 0.12], [38, 0.07], [46, 0.04]] as const;

export function Person({ seed, code, pose = "stand", glow = 0, soft = false, bare = false, label, className = "" }: PersonProps) {
  const look = lookOf(seed, code);
  const bands = soft ? SOFT.map(([reach, full], i) => ({ reach, full, band: Math.min(i + 1, 2) })) : REACH.slice(0, glow).map((reach, i) => ({ reach, full: undefined, band: i + 1 }));
  return (
    <svg
      className={`person ${className}`}
      data-pose={pose}
      data-seated={look.wheelchair || undefined}
      viewBox={`0 ${-PAPER.above} ${PAPER.width} ${PAPER.height}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <ellipse className="person-shadow" cx="120" cy="324" rx="78" ry="15" />
      <g className="person-moves">
        {bands.reverse().map(({ reach, full, band }) => (
          <g key={reach} className="person-band" opacity={full} style={{ "--band": `var(--glow-${band})`, "--band-order": band } as CSSProperties}>
            <Outline look={look} reach={reach} />
          </g>
        ))}
        <Figure look={look} bare={bare} />
      </g>
    </svg>
  );
}
