"use client";
// Una tira para deslizar con el pulgar y quedarse con una. Son botones de radio de verdad: con el teclado se entra con Tab y se pasa de una a
// otra con las flechas, y el lector de pantalla dice el nombre de cada una y cuántas hay.
import { useEffect, useRef, type ReactNode } from "react";

interface RailProps {
  /** Con qué nombre se agrupan. */
  group: string;
  label: string;
  className: string;
  picked: number;
  /** Lo que se ve de cada una, en orden. */
  children: readonly ReactNode[];
  /** Al abrir, la que tiene puesta va en el medio de la tira. */
  isLong?: boolean;
  /** Cómo se llama cada una, para quien no la ve. */
  nameOf(option: number): string;
  onPick(option: number): void;
}

export function Rail({ group, label, className, picked, isLong = false, children, nameOf, onPick }: RailProps) {
  const rail = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);
  // Después de abrir, la tira se mueve solo si hace falta para ver la elegida: el dado puede dar una que está lejos
  useEffect(() => {
    const inline = isFirst.current && isLong ? "center" : "nearest";
    isFirst.current = false;
    rail.current?.querySelector(":checked")?.parentElement?.scrollIntoView({ block: "nearest", inline });
  }, [picked, isLong]);
  return (
    <div ref={rail} role="radiogroup" aria-label={label} className={`rail ${className}`}>
      {children.map((drawing, option) => (
        <label key={option} className="rail-one">
          <input type="radio" name={group} value={option} checked={option === picked} aria-label={nameOf(option)} onChange={() => onPick(option)} />
          {drawing}
        </label>
      ))}
    </div>
  );
}
